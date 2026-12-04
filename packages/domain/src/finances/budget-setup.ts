/**
 * Guided budget setup: standard categories from a few answers, sorting bank history by
 * shop, remembered shop rules, bill finding, transfer detection and suggested amounts.
 *
 * History pulled during setup is only learned from; nothing here posts to the budget.
 */
import { roundMoney } from '../stash/money';
import { typicalBillCycle, type BillCycleGuess, type BillCycleSource, type BillLocation } from './bill-cycles';
import { SURPLUS_CAPTURE_NAME } from './budget';
import { looksLikeExpenseReturn } from './statement-budget';
import { merchantKey as merchantKeyOf } from './statement-import';
import type {
  FinanceBudgetLine,
  FinanceBudgetLineCadence,
  FinanceBudgetLineKind,
  FinanceBudgetMerchantRule,
  RepeatCycle,
} from './types';

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------------
// 1. Standard categories from the wizard's questions
// ---------------------------------------------------------------------------------

export const SETUP_HOUSING = ['mortgage', 'rent', 'owned', 'other'] as const;
export type SetupHousing = (typeof SETUP_HOUSING)[number];

export const SETUP_SPEND_TAGS = [
  'car',
  'pets',
  'health',
  'gym',
  'streaming',
  'phone',
  'kids',
  'eating',
  'transport',
  'work',
] as const;
export type SetupSpendTag = (typeof SETUP_SPEND_TAGS)[number];

export type BudgetSetupAnswers = {
  household: 'solo' | 'couple';
  kids: number;
  housing: SetupHousing;
  spends: readonly SetupSpendTag[];
};

export type StandardCategory = {
  name: string;
  kind: FinanceBudgetLineKind;
  children: string[];
  /** Leftover money goes here. */
  captureSurplus?: boolean;
};

/** The category list the wizard starts from; the user then unticks, renames or adds. */
export function standardCategories(answers: BudgetSetupAnswers): StandardCategory[] {
  const has = (tag: SetupSpendTag) => answers.spends.includes(tag);
  const out: StandardCategory[] = [];
  const add = (name: string, children: string[] = [], extra: Partial<StandardCategory> = {}) =>
    out.push({ name, kind: 'expense', children, ...extra });

  if (answers.housing === 'mortgage') add('Mortgage');
  if (answers.housing === 'rent') add('Rent');
  add('Groceries');
  add('Utilities', answers.housing === 'rent' ? ['Power', 'Water', 'Gas'] : ['Power', 'Water', 'Gas', 'Rates']);
  const insurance = answers.housing === 'rent' ? ['Contents'] : ['Home & contents'];
  if (has('car')) insurance.push('Car');
  if (has('health')) insurance.push('Health');
  add('Insurance', insurance);
  if (has('car')) add('Car', ['Fuel', 'Rego', 'Servicing']);
  const subscriptions: string[] = [];
  if (has('streaming')) subscriptions.push('Streaming');
  if (has('phone')) subscriptions.push('Internet', 'Mobile');
  if (subscriptions.length > 0) add('Subscriptions', subscriptions);
  if (has('eating')) add('Eating out');
  const health = has('gym') ? ['Gym', 'Doctor & pharmacy'] : ['Doctor & pharmacy'];
  add('Health', health);
  if (answers.kids > 0) add('Kids', has('kids') ? ['Activities', 'Clothes', 'Toys'] : ['Clothes', 'Toys']);
  if (has('pets')) add('Pets', ['Food', 'Vet']);
  if (has('transport')) add('Transport');
  if (has('work')) add('Work costs');
  add('Household', ['Homewares', 'Repairs']);
  add('Personal', ['Clothing', 'Hair & beauty']);
  add('Entertainment');
  add(SURPLUS_CAPTURE_NAME, [], { captureSurplus: true });
  return out;
}

// ---------------------------------------------------------------------------------
// 2. Grouping history by shop
// ---------------------------------------------------------------------------------

export type HistoryTxn = {
  id: string;
  date: string;
  description: string;
  merchantKey?: string;
  /** Positive = money in, negative = money out. */
  amount: number;
  accountId?: string;
};

export type ShopGroup = {
  /** Stable id: merchant key plus direction, so pay-ins and spends at one shop stay apart. */
  id: string;
  merchantKey: string;
  sample: string;
  direction: 'out' | 'in';
  count: number;
  /** Money out net of refunds (out), or money in (in). Always >= 0. */
  total: number;
  firstDate: string;
  lastDate: string;
  txns: HistoryTxn[];
};

export function txnMerchantKey(txn: Pick<HistoryTxn, 'merchantKey' | 'description'>): string {
  return (txn.merchantKey ?? '').trim() || merchantKeyOf(txn.description);
}

/**
 * Money in only counts as income when it isn't a refund from a shop: it says so, or the
 * same shop also took money out (a return nets against the spending).
 */
function txnDirection(txn: HistoryTxn, spentAt: ReadonlySet<string>): 'out' | 'in' {
  if (txn.amount < 0) return 'out';
  if (looksLikeExpenseReturn(txn.description, txn.amount)) return 'out';
  return spentAt.has(txnMerchantKey(txn)) ? 'out' : 'in';
}

export function shopGroupId(merchantKey: string, direction: 'out' | 'in'): string {
  return `${direction}:${merchantKey}`;
}

/** Groups history by shop, biggest dollar total first. */
export function groupByShop(txns: readonly HistoryTxn[]): ShopGroup[] {
  const groups = new Map<string, ShopGroup>();
  const spentAt = new Set(txns.filter((txn) => txn.amount < 0).map(txnMerchantKey));
  for (const txn of txns) {
    if (!txn.amount) continue;
    const key = txnMerchantKey(txn);
    const direction = txnDirection(txn, spentAt);
    const id = shopGroupId(key, direction);
    const group = groups.get(id) ?? {
      id,
      merchantKey: key,
      sample: txn.description,
      direction,
      count: 0,
      total: 0,
      firstDate: txn.date,
      lastDate: txn.date,
      txns: [],
    };
    group.count += 1;
    group.total = roundMoney(group.total + (direction === 'out' ? -txn.amount : txn.amount));
    if (txn.date < group.firstDate) group.firstDate = txn.date;
    if (txn.date > group.lastDate) group.lastDate = txn.date;
    group.txns.push(txn);
    groups.set(id, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      total: Math.max(0, group.total),
      txns: group.txns.slice().sort((a, b) => b.date.localeCompare(a.date)),
    }))
    .sort((a, b) => b.total - a.total || b.count - a.count || a.merchantKey.localeCompare(b.merchantKey));
}

// ---------------------------------------------------------------------------------
// 3. Shop rules ("always put this shop here")
// ---------------------------------------------------------------------------------

export type MerchantRuleOutcome = { action: 'assign'; lineId: string } | { action: 'ignore' } | null;

export function merchantRuleFor(
  rules: readonly Pick<FinanceBudgetMerchantRule, 'merchantKey' | 'action' | 'lineId'>[],
  merchantKey: string,
): MerchantRuleOutcome {
  const key = merchantKey.trim();
  const rule = rules.find((item) => item.merchantKey.trim() === key);
  if (!rule) return null;
  if (rule.action === 'ignore') return { action: 'ignore' };
  return rule.lineId ? { action: 'assign', lineId: rule.lineId } : null;
}

export type MerchantRuleDraft = { merchantKey: string; action: 'assign' | 'ignore'; lineId: string | null };

export function merchantRuleDraft(merchantKey: string, target: { lineId: string } | 'ignore'): MerchantRuleDraft {
  return target === 'ignore'
    ? { merchantKey: merchantKey.trim(), action: 'ignore', lineId: null }
    : { merchantKey: merchantKey.trim(), action: 'assign', lineId: target.lineId };
}

// ---------------------------------------------------------------------------------
// 4. Category suggestions
// ---------------------------------------------------------------------------------

type ShopRule = { parent: string; child?: string; pattern: RegExp; kind?: FinanceBudgetLineKind };

/** Ordered most specific first. Parent/child names match the standard categories. */
const SHOP_RULES: ShopRule[] = [
  { parent: 'Income', kind: 'income', pattern: /\b(salary|wages|payroll|payg|pay from|employer)\b/ },
  { parent: 'Mortgage', pattern: /\b(home loan|mortgage|loan repayment)\b/ },
  { parent: 'Rent', pattern: /\b(rent|realestate|real estate|property management|landlord)\b/ },
  { parent: 'Groceries', pattern: /\b(woolworths|woolies|coles|aldi|iga|foodworks|costco|harris farm|greengrocer|butcher|bakery|spudshed)\b/ },
  { parent: 'Utilities', child: 'Power', pattern: /\b(synergy|agl|energyaustralia|alinta|red energy|powershop|ergon|origin energy electricity|electricity)\b/ },
  { parent: 'Utilities', child: 'Gas', pattern: /\b(origin energy|origin gas|kleenheat|gas bill)\b/ },
  { parent: 'Utilities', child: 'Water', pattern: /\b(water corp|water corporation|sydney water|yarra valley water|sa water|unitywater|water)\b/ },
  { parent: 'Utilities', child: 'Rates', pattern: /\b(city of|shire of|council|rates)\b/ },
  { parent: 'Insurance', child: 'Health', pattern: /\b(medibank|bupa|hcf|nib|ahm|hbf|gmhba|health insurance)\b/ },
  { parent: 'Insurance', child: 'Car', pattern: /\b(rac insurance|racv|racq|nrma|aami|youi|budget direct car|car insurance)\b/ },
  { parent: 'Insurance', child: 'Home & contents', pattern: /\b(budget direct|allianz|suncorp|home insurance|contents insurance)\b/ },
  { parent: 'Insurance', child: 'Contents', pattern: /\b(contents insurance)\b/ },
  { parent: 'Subscriptions', child: 'Streaming', pattern: /\b(netflix|spotify|disney|stan|binge|kayo|foxtel|paramount|prime video|amazon prime|youtube premium|apple music|apple\.com\/bill)\b/ },
  { parent: 'Subscriptions', child: 'Internet', pattern: /\b(tpg|aussie broadband|superloop|iinet|nbn|internet)\b/ },
  { parent: 'Subscriptions', child: 'Mobile', pattern: /\b(telstra|optus|vodafone|belong|boost mobile|amaysim|felix)\b/ },
  { parent: 'Car', child: 'Fuel', pattern: /\b(bp|shell|caltex|ampol|7-eleven|7 eleven|puma|united petroleum|liberty|fuel|petrol)\b/ },
  { parent: 'Car', child: 'Rego', pattern: /\b(transport wa|vehicle registration|rego|service nsw|vicroads|tmr)\b/ },
  { parent: 'Car', child: 'Servicing', pattern: /\b(mechanic|autobarn|repco|tyre|tyres|car service|ultra tune|midas)\b/ },
  { parent: 'Eating out', pattern: /\b(uber eats|doordash|menulog|deliveroo|mcdonald|kfc|hungry jack|domino|subway|grill'd|cafe|restaurant|sushi|pizza)\b/ },
  // Kids' activities before Gym so "jungle gym" / "gymnastics" don't land in the adults' gym.
  { parent: 'Kids', child: 'Activities', pattern: /\b(swim|swimming|dance|gymnastics|soccer|football club|music lessons|tutoring|jungle gym|play centre|playcentre)\b/ },
  { parent: 'Health', child: 'Gym', pattern: /\b(gym|fitness|revo|anytime fitness|f45|jetts|snap fitness|goodlife|crossfit)\b/ },
  { parent: 'Health', child: 'Doctor & pharmacy', pattern: /\b(chemist|pharmacy|priceline|medical|doctor|physio|dental|dentist|pathology|radiology|hospital)\b/ },
  { parent: 'Kids', child: 'Toys', pattern: /\b(toyworld|toys|lego|mr toys)\b/ },
  { parent: 'Pets', child: 'Vet', pattern: /\b(vet|veterinary|animal hospital)\b/ },
  { parent: 'Pets', child: 'Food', pattern: /\b(petbarn|pet stock|petstock|pet food)\b/ },
  { parent: 'Transport', pattern: /\b(transperth|opal|myki|go card|translink|uber trip|didi|taxi|parking)\b/ },
  { parent: 'Household', child: 'Repairs', pattern: /\b(bunnings|mitre 10|plumber|electrician|handyman|hardware)\b/ },
  { parent: 'Household', child: 'Homewares', pattern: /\b(kmart|target|big w|ikea|spotlight|house|bed bath|myer|david jones)\b/ },
  { parent: 'Personal', child: 'Hair & beauty', pattern: /\b(hair|barber|salon|beauty|nails|mecca|sephora)\b/ },
  { parent: 'Personal', child: 'Clothing', pattern: /\b(cotton on|uniqlo|h&m|zara|rebel|jd sports|best & less|country road|myer)\b/ },
  { parent: 'Entertainment', pattern: /\b(hoyts|event cinemas|cinema|ticketek|ticketmaster|steam|playstation|nintendo|xbox|bowling|pub|tavern|bar)\b/ },
  { parent: SURPLUS_CAPTURE_NAME, pattern: /\b(vanguard|commsec|stake|raiz|spaceship|pearler|selfwealth|term deposit|etf)\b/ },
];

/** Other names people use for the same standard category. */
const NAME_ALIASES: Record<string, string[]> = {
  mortgage: ['housing', 'home loan'],
  rent: ['housing'],
  groceries: ['groceries & food', 'food', 'supermarket'],
  utilities: ['rates & utilities', 'bills'],
  insurance: ['insurances'],
  health: ['healthcare', 'medical', 'medical & health'],
  'eating out': ['dining out', 'takeaway', 'restaurants'],
  car: ['transport', 'vehicle', 'car costs'],
  subscriptions: ['subscription'],
  household: ['homewares', 'home'],
  personal: ['hair, beauty & fashion', 'clothing'],
  streaming: ['netflix', 'streaming services'],
  'savings & investments': ['savings', 'savings and investments', 'investments'],
};

const norm = (name: string) => name.trim().toLowerCase();

function nameMatches(lineName: string, wanted: string): boolean {
  const name = norm(lineName);
  const target = norm(wanted);
  return name === target || (NAME_ALIASES[target] ?? []).includes(name);
}

type SuggestLine = Pick<FinanceBudgetLine, 'id' | 'name' | 'kind' | 'parentId'>;

export type CategorySuggestion = {
  lineId: string;
  /** 0–1. At or above AUTO_SORT_CONFIDENCE the shop is sorted without asking. */
  confidence: number;
};

export const AUTO_SORT_CONFIDENCE = 0.85;

function findLine(lines: readonly SuggestLine[], rule: ShopRule): CategorySuggestion | null {
  const kind = rule.kind ?? 'expense';
  if (kind === 'income') {
    const income = lines.filter((line) => line.kind === 'income' && !line.parentId);
    return income[0] ? { lineId: income[0].id, confidence: income.length === 1 ? 0.8 : 0.6 } : null;
  }
  const parents = lines.filter((line) => line.kind === kind && !line.parentId && nameMatches(line.name, rule.parent));
  for (const parent of parents) {
    if (!rule.child) return { lineId: parent.id, confidence: 0.9 };
    const child = lines.find((line) => line.parentId === parent.id && nameMatches(line.name, rule.child!));
    if (child) return { lineId: child.id, confidence: 0.92 };
  }
  if (rule.child) {
    const loose = lines.find((line) => line.kind === kind && line.parentId && nameMatches(line.name, rule.child!));
    if (loose) return { lineId: loose.id, confidence: 0.8 };
    // Right area but no matching subcategory: suggest, don't auto-sort.
    if (parents[0]) return { lineId: parents[0].id, confidence: 0.7 };
  }
  return null;
}

/** Best-guess category for a shop from its name. Null when nothing matches. */
export function suggestCategory(
  shop: Pick<ShopGroup, 'merchantKey' | 'sample' | 'direction'>,
  lines: readonly SuggestLine[],
): CategorySuggestion | null {
  const haystack = ` ${norm(`${shop.merchantKey} ${shop.sample}`)} `;
  for (const rule of SHOP_RULES) {
    const ruleKind = rule.kind ?? 'expense';
    if (ruleKind === 'income' && shop.direction === 'out') continue;
    if (!rule.pattern.test(haystack)) continue;
    // First matching rule decides: if its category doesn't exist, ask rather than fall
    // through to a weaker match (a kids' "jungle gym" is not the adults' Gym).
    const found = findLine(lines, rule);
    // Money in from a shop is a refund against its spending: suggest, never auto-sort.
    if (found && ruleKind === 'expense' && shop.direction === 'in') {
      return { ...found, confidence: Math.min(found.confidence, REFUND_CONFIDENCE) };
    }
    return found;
  }
  return null;
}

/** Below AUTO_SORT_CONFIDENCE so a credit from a shop is always confirmed. */
const REFUND_CONFIDENCE = 0.7;

// ---------------------------------------------------------------------------------
// 5. Transfers between own accounts and card repayments
// ---------------------------------------------------------------------------------

const TRANSFER_TEXT = [
  /\b(tfr|transfer|xfer|xfr)\b/,
  /\b(internal transfer|own account|between accounts|to savings|from savings|offset)\b/,
  /\b(payment received|thank you payment|card repayment|credit card payment|cc payment|bpay .*card)\b/,
];

export function looksLikeTransferText(text: string): boolean {
  const value = norm(text);
  return TRANSFER_TEXT.some((pattern) => pattern.test(value));
}

/**
 * Ids of transactions that cancel out between the household's own accounts: the same
 * amount out of one account and into another within a few days.
 */
export function findTransferPairs(txns: readonly HistoryTxn[], maxDays = 3): Set<string> {
  const inflows = txns.filter((txn) => txn.amount > 0);
  const used = new Set<string>();
  const out = new Set<string>();
  for (const debit of txns) {
    if (debit.amount >= 0) continue;
    const debitDay = Date.parse(`${debit.date}T00:00:00Z`);
    const match = inflows.find(
      (credit) =>
        !used.has(credit.id) &&
        Math.abs(credit.amount + debit.amount) < 0.005 &&
        (!credit.accountId || !debit.accountId || credit.accountId !== debit.accountId) &&
        Math.abs(Date.parse(`${credit.date}T00:00:00Z`) - debitDay) <= maxDays * DAY_MS,
    );
    if (!match) continue;
    used.add(match.id);
    out.add(debit.id);
    out.add(match.id);
  }
  return out;
}

// ---------------------------------------------------------------------------------
// 6. Bill finder
// ---------------------------------------------------------------------------------

export type RecurringCharge = {
  /** Calendar cadence for monthly-and-longer bills; null when a day cycle fits better. */
  cadence: FinanceBudgetLineCadence | null;
  /** Weekly / fortnightly / every-4-weeks bills. */
  repeatCycle: RepeatCycle | null;
  /** Amount each time: the latest charge when fixed, the average when it varies. */
  amount: number;
  varies: boolean;
  /** Month (1–12) of the latest charge, used to anchor calendar cadences. */
  anchorMonth: number;
  lastDate: string;
  nextDate: string;
  count: number;
  /**
   * History was too short to see the bill repeat, so the cycle is the usual one for this
   * kind of bill (see typicalBillCycle) and the user should confirm it.
   */
  guess?: { source: BillCycleSource | 'none'; region: string | null };
};

type Band = { min: number; max: number; minCount: number } & (
  | { cadence: FinanceBudgetLineCadence; cycle?: never }
  | { cycle: RepeatCycle; cadence?: never }
);

const BANDS: Band[] = [
  { cycle: 'weekly', min: 6, max: 8, minCount: 3 },
  { cycle: 'fortnightly', min: 12, max: 16, minCount: 3 },
  { cadence: 'monthly', min: 26, max: 35, minCount: 2 },
  { cadence: 'bimonthly', min: 54, max: 68, minCount: 2 },
  { cadence: 'quarterly', min: 82, max: 100, minCount: 2 },
  { cadence: 'half_yearly', min: 170, max: 195, minCount: 2 },
  { cadence: 'yearly', min: 350, max: 380, minCount: 2 },
];

/** More than this spread between charges = "varies" (power, water). */
const VARIES_SPREAD = 0.05;
/** Beyond this it's ordinary shopping, not a bill. */
const MAX_BILL_SPREAD = 0.6;

const CADENCE_MONTHS: Record<FinanceBudgetLineCadence, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

/** Same day of month, n months later (clamped to the month's last day). */
function addMonths(iso: string, months: number): string {
  const year = Number(iso.slice(0, 4));
  const monthIndex = Number(iso.slice(5, 7)) - 1 + months;
  const day = Number(iso.slice(8, 10));
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex, Math.min(day, last))).toISOString().slice(0, 10);
}

function median(values: readonly number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Categories whose payees are bills by nature: amounts and timing vary, they still repeat. */
const BILLER_RULES = SHOP_RULES.filter(
  (rule) =>
    rule.parent === 'Utilities' ||
    rule.parent === 'Insurance' ||
    rule.child === 'Internet' ||
    rule.child === 'Mobile' ||
    rule.child === 'Rego',
);

/** Power, water, gas, rates, insurance, phone, internet, rego. */
export function isKnownBiller(text: string): boolean {
  const haystack = ` ${norm(text)} `;
  return BILLER_RULES.some((rule) => rule.pattern.test(haystack));
}

export type DetectRecurringOptions = {
  /**
   * A known biller (see isKnownBiller): uneven gaps and changing amounts are still a bill,
   * and a single charge across a year or more of history is a yearly bill.
   */
  biller?: boolean;
  /** Days of history the charges were drawn from (for the single-charge yearly rule). */
  historyDays?: number;
  /** Usual cycle for this biller where the household lives, for when history can't tell. */
  typical?: BillCycleGuess | null;
};

const DEFAULT_LOCATION: BillLocation = { country: null, region: null };

/** With no usual cycle known, a single charge across a year of history is taken as yearly. */
const YEARLY_SINGLE_MIN_DAYS = 300;

/** Nearest band to an average gap, within 1.5× either way. */
function nearestBand(gap: number, count: number): Band | null {
  let best: Band | null = null;
  let bestScore = Infinity;
  for (const band of BANDS) {
    if (count < band.minCount) continue;
    const score = Math.abs(Math.log(gap / ((band.min + band.max) / 2)));
    if (score < bestScore) {
      best = band;
      bestScore = score;
    }
  }
  return best && bestScore <= Math.log(1.5) ? best : null;
}

/**
 * Looks for a regular charge: same shop at a steady interval with similar amounts.
 * Needs at least two charges (three for weekly/fortnightly); a one-off yearly charge
 * can't be told apart from a single purchase — except from a known biller.
 */
export function detectRecurring(
  txns: readonly Pick<HistoryTxn, 'date' | 'amount'>[],
  options: DetectRecurringOptions = {},
): RecurringCharge | null {
  return options.biller ? detectBill(txns, options.historyDays ?? 0, options.typical ?? null) : detectSteady(txns);
}

/** Charges per day, oldest first; refunds aren't charges. */
function chargesByDay(txns: readonly Pick<HistoryTxn, 'date' | 'amount'>[]): [string, number][] {
  const byDay = new Map<string, number>();
  for (const txn of txns) {
    if (txn.amount >= 0) continue;
    byDay.set(txn.date, roundMoney((byDay.get(txn.date) ?? 0) - txn.amount));
  }
  return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Known billers: timing by average gap, any amounts (rates, water and premiums move). */
function detectBill(
  txns: readonly Pick<HistoryTxn, 'date' | 'amount'>[],
  historyDays: number,
  typical: BillCycleGuess | null,
): RecurringCharge | null {
  const charges = chargesByDay(txns);
  if (charges.length === 0) return null;
  const amounts = charges.map(([, amount]) => amount);
  const [lastDate, lastAmount] = charges[charges.length - 1]!;
  const lastDay = Date.parse(`${lastDate}T00:00:00Z`) / DAY_MS;
  const base = { anchorMonth: Number(lastDate.slice(5, 7)), lastDate, count: charges.length };

  const mean = amounts.reduce((sum, value) => sum + value, 0) / amounts.length;
  const spread = (Math.max(...amounts) - Math.min(...amounts)) / Math.max(mean, 0.01);
  const varies = spread > VARIES_SPREAD;
  // Can't see it repeat (one notice, or an account change broke the pattern): a bill on
  // its usual cycle for the user to confirm — never one charge spread over the history.
  const guessed = (): RecurringCharge => {
    const fallback: FinanceBudgetLineCadence = historyDays >= YEARLY_SINGLE_MIN_DAYS ? 'yearly' : 'quarterly';
    const cadence = typical?.cadence ?? fallback;
    return {
      ...base,
      cadence,
      repeatCycle: null,
      amount: roundMoney(charges.length > 1 && varies ? mean : lastAmount),
      varies: charges.length > 1 && varies,
      nextDate: addMonths(lastDate, CADENCE_MONTHS[cadence]),
      guess: typical ? { source: typical.source, region: typical.region } : { source: 'none', region: null },
    };
  };

  if (charges.length === 1) return guessed();

  const firstDay = Date.parse(`${charges[0]![0]}T00:00:00Z`) / DAY_MS;
  const gap = (lastDay - firstDay) / (charges.length - 1);
  const band = nearestBand(gap, charges.length);
  if (!band) return guessed();
  // Two bills can't tell a long cycle from missing bills (an account changed between them):
  // when they disagree with the usual cycle, ask with the usual one.
  if (charges.length < 3 && typical && band.cadence !== typical.cadence) return guessed();
  const cadence = band.cadence ?? null;
  return {
    ...base,
    cadence,
    repeatCycle: band.cycle ?? null,
    amount: roundMoney(varies ? mean : lastAmount),
    varies,
    nextDate: cadence
      ? addMonths(lastDate, CADENCE_MONTHS[cadence])
      : new Date((lastDay + Math.round(gap)) * DAY_MS).toISOString().slice(0, 10),
  };
}

function detectSteady(txns: readonly Pick<HistoryTxn, 'date' | 'amount'>[]): RecurringCharge | null {
  const charges = chargesByDay(txns);
  if (charges.length < 2) return null;
  const days = charges.map(([date]) => Date.parse(`${date}T00:00:00Z`) / DAY_MS);
  const gaps = days.slice(1).map((day, index) => day - days[index]!);
  const gap = median(gaps);
  const band = BANDS.find((item) => gap >= item.min && gap <= item.max);
  if (!band || charges.length < band.minCount) return null;
  if (!gaps.every((value) => value >= band.min && value <= band.max)) return null;

  const amounts = charges.map(([, amount]) => amount);
  const typical = median(amounts);
  if (typical <= 0) return null;
  const spread = (Math.max(...amounts) - Math.min(...amounts)) / typical;
  if (spread > MAX_BILL_SPREAD) return null;
  // Two similar visits a month apart could just be shopping; ask for steadier amounts.
  if (charges.length === 2 && spread > 0.15) return null;

  const [lastDate, lastAmount] = charges[charges.length - 1]!;
  const previous = charges[charges.length - 2]![1];
  // A one-off price rise (18.99 → 20.99, 20.99) is a fixed bill at the new price.
  const steadyLately = Math.abs(lastAmount - previous) <= previous * 0.01;
  const varies = spread > VARIES_SPREAD && !(charges.length >= 3 && steadyLately);
  const mean = amounts.reduce((sum, value) => sum + value, 0) / amounts.length;
  let cycle: RepeatCycle | null = band.cycle ?? null;
  let cadence: FinanceBudgetLineCadence | null = band.cadence ?? null;
  // Exactly 28 days every time is "every 4 weeks", not monthly (13 charges a year, not 12).
  if (cadence === 'monthly' && charges.length >= 3 && gaps.every((value) => value === 28)) {
    cycle = 'four_weekly';
    cadence = null;
  }
  const nextDate = cadence
    ? addMonths(lastDate, CADENCE_MONTHS[cadence])
    : new Date((days[days.length - 1]! + Math.round(gap)) * DAY_MS).toISOString().slice(0, 10);
  return {
    cadence,
    repeatCycle: cycle,
    amount: roundMoney(varies ? mean : lastAmount),
    varies,
    anchorMonth: Number(lastDate.slice(5, 7)),
    lastDate,
    nextDate,
    count: charges.length,
  };
}

// ---------------------------------------------------------------------------------
// 7. Sorting a shop: rule > transfer > suggestion
// ---------------------------------------------------------------------------------

export type ShopSortStatus = 'auto' | 'suggest' | 'transfer' | 'unknown';

export type ShopSort = {
  shop: ShopGroup;
  status: ShopSortStatus;
  /** Where it's sorted (auto) or suggested to go. */
  lineId: string | null;
  /** A saved rule says to ignore this shop. */
  ignored: boolean;
  recurring: RecurringCharge | null;
};

/**
 * Days of history behind each account (oldest to newest transaction). A shop's span is the
 * longest of the accounts it was paid from — a card with one month of history can't show
 * that a bill is yearly, even when another account goes back a year.
 */
function accountSpans(shops: readonly Pick<ShopGroup, 'txns'>[]): Map<string, number> {
  const range = new Map<string, { first: string; last: string }>();
  for (const shop of shops) {
    for (const txn of shop.txns) {
      const key = txn.accountId ?? '';
      const current = range.get(key);
      if (!current) range.set(key, { first: txn.date, last: txn.date });
      else {
        if (txn.date < current.first) current.first = txn.date;
        if (txn.date > current.last) current.last = txn.date;
      }
    }
  }
  const out = new Map<string, number>();
  for (const [key, { first, last }] of range) {
    out.set(key, (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY_MS);
  }
  return out;
}

function shopSpanDays(shop: Pick<ShopGroup, 'txns'>, spans: ReadonlyMap<string, number>): number {
  return shop.txns.reduce((max, txn) => Math.max(max, spans.get(txn.accountId ?? '') ?? 0), 0);
}

export function sortShops(input: {
  shops: readonly ShopGroup[];
  lines: readonly SuggestLine[];
  rules?: readonly Pick<FinanceBudgetMerchantRule, 'merchantKey' | 'action' | 'lineId'>[];
  /** Transaction ids that are transfers between the household's own accounts. */
  transferIds?: ReadonlySet<string>;
  /** Where the household is, for usual billing cycles. */
  location?: BillLocation;
}): ShopSort[] {
  const lineIds = new Set(input.lines.map((line) => line.id));
  const spans = accountSpans(input.shops);
  return input.shops.map((shop) => {
    const recurring =
      shop.direction === 'out'
        ? detectRecurring(shop.txns, {
            biller: isKnownBiller(`${shop.merchantKey} ${shop.sample}`),
            historyDays: shopSpanDays(shop, spans),
            typical: typicalBillCycle(`${shop.merchantKey} ${shop.sample}`, input.location ?? DEFAULT_LOCATION),
          })
        : null;
    const rule = merchantRuleFor(input.rules ?? [], shop.merchantKey);
    if (rule?.action === 'ignore') return { shop, status: 'auto', lineId: null, ignored: true, recurring };
    if (rule?.action === 'assign' && lineIds.has(rule.lineId)) {
      return { shop, status: 'auto', lineId: rule.lineId, ignored: false, recurring };
    }
    const allTransfers = shop.txns.length > 0 && shop.txns.every((txn) => input.transferIds?.has(txn.id));
    if (allTransfers || looksLikeTransferText(`${shop.merchantKey} ${shop.sample}`)) {
      return { shop, status: 'transfer', lineId: null, ignored: false, recurring: null };
    }
    const suggestion = suggestCategory(shop, input.lines);
    if (!suggestion) return { shop, status: 'unknown', lineId: null, ignored: false, recurring };
    return {
      shop,
      status: suggestion.confidence >= AUTO_SORT_CONFIDENCE ? 'auto' : 'suggest',
      lineId: suggestion.lineId,
      ignored: false,
      recurring,
    };
  });
}

/** Percent of history dollars that are sorted or ignored (biggest shops count most). */
export function sortedPercent(
  shops: readonly Pick<ShopGroup, 'id' | 'total'>[],
  doneIds: ReadonlySet<string>,
): number {
  const total = shops.reduce((sum, shop) => sum + shop.total, 0);
  if (total <= 0) return shops.length > 0 && shops.every((shop) => doneIds.has(shop.id)) ? 100 : 0;
  const done = shops.reduce((sum, shop) => sum + (doneIds.has(shop.id) ? shop.total : 0), 0);
  return Math.round((done / total) * 100);
}

// ---------------------------------------------------------------------------------
// 8. Suggested amounts
// ---------------------------------------------------------------------------------

/** How many months a history window covers (partial months count partly). */
export function historyMonths(from: string, to: string): number {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
  if (!Number.isFinite(days) || days <= 0) return 1;
  return Math.max(1, days / (365.25 / 12));
}

/** Friendly budget figure: $1,738 → $1,740, $87 → $85, $16.40 → $16. */
export function roundBudgetAmount(value: number): number {
  if (!(value > 0)) return 0;
  const step = value < 20 ? 1 : value < 100 ? 5 : value < 1000 ? 10 : 50;
  return Math.max(step, Math.round(value / step) * step);
}

export type LineAmountSuggestion = {
  lineId: string;
  /** Average spend per month over the history window. */
  average: number;
  /** Rounded figure to prefill. */
  suggested: number;
};

/**
 * Average monthly spend (or income) per category from sorted history.
 * `lineIdFor` returns where each transaction was sorted, or null if unsorted/ignored.
 */
export function suggestedLineAmounts(input: {
  txns: readonly HistoryTxn[];
  lineIdFor: (txn: HistoryTxn) => string | null;
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind'>[];
  from: string;
  to: string;
}): LineAmountSuggestion[] {
  const months = historyMonths(input.from, input.to);
  const kindById = new Map(input.lines.map((line) => [line.id, line.kind]));
  const sums = new Map<string, number>();
  for (const txn of input.txns) {
    const lineId = input.lineIdFor(txn);
    if (!lineId || !kindById.has(lineId)) continue;
    const delta = kindById.get(lineId) === 'income' ? txn.amount : -txn.amount;
    sums.set(lineId, (sums.get(lineId) ?? 0) + delta);
  }
  return [...sums.entries()]
    .map(([lineId, sum]) => {
      const average = roundMoney(Math.max(0, sum) / months);
      return { lineId, average, suggested: roundBudgetAmount(average) };
    })
    .filter((row) => row.average > 0);
}
