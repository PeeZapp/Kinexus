/**
 * Guided budget setup: wizard state, screen order and the pure steps that turn answers,
 * sorted history and bills into budget lines. Everything here is plain data so the whole
 * state can live in finance_budgets.setup_state and resume after the bank redirect.
 */
import * as Crypto from 'expo-crypto';

import {
  REPEAT_CYCLES,
  SURPLUS_CAPTURE_NAME,
  SUNDRY_INCOME_NAME,
  findTransferPairs,
  groupByShop,
  merchantRuleDraft,
  monthStartIso,
  plannedForMonth,
  repeatsPerYear,
  roundBudgetAmount,
  sortShops,
  standardCategories,
  suggestedLineAmounts,
  lineMonthlyAverage,
  parseMoney,
  type BillCycleSource,
  type BillLocation,
  type BudgetSetupAnswers,
  type FinanceBudgetLine,
  type FinanceBudgetLineCadence,
  type FinanceBudgetMerchantRule,
  type HistoryTxn,
  type MerchantRuleDraft,
  type RepeatCycle,
  type ShopGroup,
  type ShopSort,
} from '@kinexus/domain';

import type { BudgetLineDraft } from '@/src/features/finances/use-finances-sync';

export type SetupScreen =
  | 'welcome'
  | 'household'
  | 'home'
  | 'applies'
  | 'pay'
  | 'categories'
  | 'source'
  | 'connect'
  | 'loading'
  | 'csv'
  | 'sort'
  | 'bills'
  | 'amounts'
  | 'leftover'
  | 'summary'
  | 'finished';

export type SetupSource = 'bank' | 'csv' | 'manual';

export type SetupPayer = { id: string; name: string; cycle: RepeatCycle; nextPay: string; amount: string };

export type SetupCat = {
  id: string;
  name: string;
  parentId: string | null;
  on: boolean;
  captureSurplus?: boolean;
};

export const BILL_CADENCES = [
  'weekly',
  'fortnightly',
  'four_weekly',
  'monthly',
  'bimonthly',
  'quarterly',
  'half_yearly',
  'yearly',
] as const;
export type BillCadence = (typeof BILL_CADENCES)[number];

export const BILL_CADENCE_LABELS: Record<BillCadence, string> = {
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  four_weekly: 'Every 4 weeks',
  monthly: 'Monthly',
  bimonthly: 'Every 2 months',
  quarterly: 'Quarterly',
  half_yearly: 'Every 6 months',
  yearly: 'Yearly',
};

export const PAY_CYCLE_LABELS: Record<RepeatCycle, string> = {
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  four_weekly: 'Every 4 weeks',
  semi_monthly: 'Twice a month',
  monthly: 'Monthly',
};

export type SetupBill = {
  id: string;
  name: string;
  amount: string;
  cadence: BillCadence;
  nextDue: string;
  varies: boolean;
  directDebit: boolean;
  lineId: string | null;
  shopId?: string;
  merchantKey?: string;
  /**
   * History couldn't show how often it comes: the cycle is the usual one for this bill
   * (region e.g. "WA") and waits for the user to confirm. Cleared once they pick.
   */
  cycleGuess?: { source: BillCycleSource | 'none' | 'ai'; region: string | null } | null;
  /** Latest charge seen in history, so a changed cycle can move the next due date. */
  lastDate?: string;
};

const CYCLE_DAYS: Partial<Record<BillCadence, number>> = { weekly: 7, fortnightly: 14, four_weekly: 28 };
const CYCLE_MONTHS: Partial<Record<BillCadence, number>> = { monthly: 1, bimonthly: 2, quarterly: 3, half_yearly: 6, yearly: 12 };

/** First due date after `lastDate` on this cycle that isn't in the past. */
export function nextDueAfter(lastDate: string, cadence: BillCadence, today = todayIso()): string {
  const [y, m, d] = lastDate.split('-').map(Number) as [number, number, number];
  for (let step = 1; step < 400; step += 1) {
    const days = CYCLE_DAYS[cadence];
    const date = days
      ? new Date(Date.UTC(y, m - 1, d + days * step))
      : new Date(Date.UTC(y, m - 1 + (CYCLE_MONTHS[cadence] ?? 1) * step, 1));
    if (!days) date.setUTCDate(Math.min(d, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
    const iso = date.toISOString().slice(0, 10);
    if (iso >= today) return iso;
  }
  return today;
}

/** Bills whose cycle is a guess the user hasn't confirmed yet. */
export function unconfirmedBills(bills: readonly SetupBill[]): number {
  return bills.filter((bill) => bill.cycleGuess).length;
}

export type SetupState = {
  v: 1;
  answers: BudgetSetupAnswers;
  payers: SetupPayer[];
  cats: SetupCat[];
  /** Answers the category list was last built from; rebuilt only when they change. */
  catsFor: string;
  source: SetupSource | null;
  historyMonths: number;
  history: { from: string; to: string } | null;
  csvTxns: HistoryTxn[] | null;
  /** Bank setup: statements from old (closed/replaced) accounts, learned from alongside the feed. */
  extraTxns: HistoryTxn[] | null;
  /** Shop id -> line id, or 'ignore'. Only what the user chose; auto sorts are derived. */
  assign: Record<string, string>;
  /** Transaction id -> line id or 'ignore', overriding its shop. */
  txnAssign: Record<string, string>;
  billsBuilt: boolean;
  bills: SetupBill[];
  amountsBuilt: boolean;
  amounts: Record<string, string>;
  leftover: 'savings' | 'buffer';
  trackingStart: string;
  /** Stable id for the always-on Sundry income line. */
  sundryId: string;
};

export const IGNORE = 'ignore';

export function newId(): string {
  return Crypto.randomUUID();
}

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function initialSetupState(now = new Date()): SetupState {
  return {
    v: 1,
    answers: { household: 'solo', kids: 0, housing: 'mortgage', spends: [] },
    payers: [{ id: newId(), name: 'Me', cycle: 'fortnightly', nextPay: todayIso(now), amount: '' }],
    cats: [],
    catsFor: '',
    source: null,
    historyMonths: 3,
    history: null,
    csvTxns: null,
    extraTxns: null,
    assign: {},
    txnAssign: {},
    billsBuilt: false,
    bills: [],
    amountsBuilt: false,
    amounts: {},
    leftover: 'savings',
    trackingStart: monthStartIso(now),
    sundryId: newId(),
  };
}

/** Accepts whatever was saved (or nothing) and fills gaps so an old save never crashes. */
export function restoreSetupState(raw: unknown): SetupState {
  const base = initialSetupState();
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return base;
  return { ...base, ...(raw as Partial<SetupState>) };
}

export function answersKey(answers: BudgetSetupAnswers): string {
  return JSON.stringify([answers.household, answers.kids > 0, answers.housing, [...answers.spends].sort()]);
}

/** Standard categories as a flat, tickable list (subcategories point at their parent). */
export function buildCats(answers: BudgetSetupAnswers): SetupCat[] {
  const out: SetupCat[] = [];
  for (const cat of standardCategories(answers)) {
    const id = newId();
    out.push({ id, name: cat.name, parentId: null, on: true, captureSurplus: cat.captureSurplus });
    for (const child of cat.children) out.push({ id: newId(), name: child, parentId: id, on: true });
  }
  return out;
}

/** Categories still in use: ticked, and (for subcategories) under a ticked parent. */
export function activeCats(cats: readonly SetupCat[]): SetupCat[] {
  const on = new Set(cats.filter((cat) => cat.on && !cat.parentId).map((cat) => cat.id));
  return cats.filter((cat) => cat.on && (!cat.parentId || on.has(cat.parentId)));
}

export function payerLineName(payer: SetupPayer, payers: readonly SetupPayer[]): string {
  const name = payer.name.trim();
  if (payers.length === 1 && (!name || name.toLowerCase() === 'me')) return 'Pay';
  return name ? `${name}’s pay` : 'Pay';
}

export type WizardLine = Pick<FinanceBudgetLine, 'id' | 'name' | 'kind' | 'parentId'> & { capture?: boolean };

/** The categories as budget lines (income = payers + Sundry), for sorting and the picker. */
export function wizardLines(state: SetupState): WizardLine[] {
  const income: WizardLine[] = state.payers.map((payer) => ({
    id: payer.id,
    name: payerLineName(payer, state.payers),
    kind: 'income',
    parentId: null,
  }));
  income.push({ id: state.sundryId, name: SUNDRY_INCOME_NAME, kind: 'income', parentId: null });
  const spending: WizardLine[] = activeCats(state.cats).map((cat) => ({
    id: cat.id,
    name: cat.name,
    kind: 'expense',
    parentId: cat.parentId,
    capture: Boolean(cat.captureSurplus),
  }));
  return [...income, ...spending];
}

export function linePath(lines: readonly WizardLine[], lineId: string | null | undefined): string {
  if (!lineId) return '';
  if (lineId === IGNORE) return 'Ignored';
  const line = lines.find((item) => item.id === lineId);
  if (!line) return '';
  if (!line.parentId) return line.name;
  const parent = lines.find((item) => item.id === line.parentId);
  return parent ? `${parent.name} › ${line.name}` : line.name;
}

// ---------------------------------------------------------------------------------
// Screen order and progress
// ---------------------------------------------------------------------------------

export const SETUP_GROUPS = ['Basics', 'Amounts', 'Sort', 'Bills', 'Finish'] as const;

const SCREEN_GROUP: Record<SetupScreen, number> = {
  welcome: -1,
  household: 0,
  home: 0,
  applies: 0,
  pay: 0,
  categories: 0,
  source: 1,
  connect: 1,
  loading: 1,
  csv: 1,
  sort: 2,
  bills: 3,
  amounts: 3,
  leftover: 4,
  summary: 4,
  finished: 5,
};

export function screenGroup(screen: SetupScreen): number {
  return SCREEN_GROUP[screen];
}

export function screenOrder(source: SetupSource | null): SetupScreen[] {
  const head: SetupScreen[] = ['welcome', 'household', 'home', 'applies', 'pay', 'categories', 'source'];
  const middle: SetupScreen[] =
    source === 'bank' ? ['connect', 'loading', 'sort'] : source === 'csv' ? ['csv', 'sort'] : [];
  return [...head, ...middle, 'bills', 'amounts', 'leftover', 'summary', 'finished'];
}

/** Back skips the loading screen (it runs once, on the way forward). */
export function previousScreen(screen: SetupScreen, source: SetupSource | null): SetupScreen | null {
  const order = screenOrder(source);
  let index = order.indexOf(screen) - 1;
  while (index >= 0 && order[index] === 'loading') index -= 1;
  return index >= 0 ? order[index]! : null;
}

export function nextScreen(screen: SetupScreen, source: SetupSource | null): SetupScreen | null {
  const order = screenOrder(source);
  const index = order.indexOf(screen);
  return index >= 0 && index < order.length - 1 ? order[index + 1]! : null;
}

/** Fill of each progress segment, 0–1. */
export function progressFill(screen: SetupScreen, source: SetupSource | null, sortPercent: number): number[] {
  const group = screenGroup(screen);
  const order = screenOrder(source);
  return SETUP_GROUPS.map((_, index) => {
    if (index < group) return 1;
    if (index > group) return 0;
    if (screen === 'sort') return Math.max(0.05, sortPercent / 100);
    const ids = order.filter((id) => screenGroup(id) === index);
    return (ids.indexOf(screen) + 1) / Math.max(1, ids.length);
  });
}

/**
 * Bank history plus any old-account statements, clipped to the history window so monthly
 * averages stay right. Statement rows already in the feed (same day and amount) are skipped.
 */
export function mergeHistory(
  bank: readonly HistoryTxn[],
  extra: readonly HistoryTxn[] | null,
  window: { from: string; to: string } | null,
): HistoryTxn[] {
  if (!extra || extra.length === 0) return [...bank];
  const seen = new Set(bank.map((txn) => `${txn.date}|${txn.amount}`));
  const added = extra.filter(
    (txn) => (!window || (txn.date >= window.from && txn.date <= window.to)) && !seen.has(`${txn.date}|${txn.amount}`),
  );
  return [...bank, ...added];
}

// ---------------------------------------------------------------------------------
// Sorting history
// ---------------------------------------------------------------------------------

export type SortView = {
  shops: ShopGroup[];
  sorts: ShopSort[];
  /** Where each shop ends up: line id, 'ignore', or null (still to sort). */
  target: Map<string, string | null>;
  shopOfTxn: Map<string, string>;
};

export function buildSortView(
  txns: readonly HistoryTxn[],
  lines: readonly WizardLine[],
  rules: readonly Pick<FinanceBudgetMerchantRule, 'merchantKey' | 'action' | 'lineId'>[],
  assign: Record<string, string>,
  location?: BillLocation,
): SortView {
  const shops = groupByShop(txns);
  const sorts = sortShops({ shops, lines, rules, transferIds: findTransferPairs(txns), location });
  const lineIds = new Set(lines.map((line) => line.id));
  const target = new Map<string, string | null>();
  const shopOfTxn = new Map<string, string>();
  for (const sort of sorts) {
    for (const txn of sort.shop.txns) shopOfTxn.set(txn.id, sort.shop.id);
    const chosen = assign[sort.shop.id];
    if (chosen === IGNORE || (chosen && lineIds.has(chosen))) {
      target.set(sort.shop.id, chosen);
    } else if (sort.status === 'auto') {
      target.set(sort.shop.id, sort.ignored ? IGNORE : sort.lineId);
    } else {
      target.set(sort.shop.id, null);
    }
  }
  return { shops, sorts, target, shopOfTxn };
}

export function sortPercent(view: SortView): number {
  const total = view.shops.reduce((sum, shop) => sum + shop.total, 0);
  if (total <= 0) return view.shops.length === 0 ? 100 : 0;
  const done = view.shops.reduce((sum, shop) => sum + (view.target.get(shop.id) ? shop.total : 0), 0);
  return Math.round((done / total) * 100);
}

export function txnTarget(view: SortView, txnAssign: Record<string, string>, txn: HistoryTxn): string | null {
  const own = txnAssign[txn.id];
  if (own) return own === IGNORE ? null : own;
  const shopId = view.shopOfTxn.get(txn.id);
  const target = shopId ? view.target.get(shopId) : null;
  return target && target !== IGNORE ? target : null;
}

/** Shop names read better than bank keys: "NETFLIX.COM" -> "Netflix.com". */
export function shopName(shop: Pick<ShopGroup, 'merchantKey' | 'sample'>): string {
  const raw = (shop.merchantKey || shop.sample).trim();
  return raw
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word.length <= 3 && /^[a-z]+$/.test(word) && word !== 'the' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export function merchantRulesFor(view: SortView): MerchantRuleDraft[] {
  const out: MerchantRuleDraft[] = [];
  for (const shop of view.shops) {
    const target = view.target.get(shop.id);
    if (!target) continue;
    out.push(merchantRuleDraft(shop.merchantKey, target === IGNORE ? 'ignore' : { lineId: target }));
  }
  return out;
}

// ---------------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------------

function cadenceOf(sort: ShopSort): BillCadence | null {
  const recurring = sort.recurring;
  if (!recurring) return null;
  if (recurring.repeatCycle === 'weekly' || recurring.repeatCycle === 'fortnightly' || recurring.repeatCycle === 'four_weekly') {
    return recurring.repeatCycle;
  }
  return recurring.cadence ?? null;
}

/** Bills found in history: every repeating charge that wasn't ignored. */
export function billsFromHistory(view: SortView, lines: readonly WizardLine[]): SetupBill[] {
  const order = new Map(lines.map((line, index) => [line.id, index]));
  const rootOf = (lineId: string | null) => {
    const line = lines.find((item) => item.id === lineId);
    return line?.parentId ?? line?.id ?? null;
  };
  const bills: SetupBill[] = [];
  for (const sort of view.sorts) {
    const target = view.target.get(sort.shop.id) ?? sort.lineId;
    if (target === IGNORE || sort.status === 'transfer' || sort.shop.direction !== 'out') continue;
    const cadence = cadenceOf(sort);
    if (!cadence || !sort.recurring) continue;
    bills.push({
      id: newId(),
      name: shopName(sort.shop),
      amount: String(sort.recurring.amount),
      cadence,
      nextDue: sort.recurring.guess ? nextDueAfter(sort.recurring.lastDate, cadence) : sort.recurring.nextDate,
      varies: sort.recurring.varies,
      directDebit: true,
      lineId: target ?? null,
      shopId: sort.shop.id,
      merchantKey: sort.shop.merchantKey,
      cycleGuess: sort.recurring.guess ?? null,
      lastDate: sort.recurring.lastDate,
    });
  }
  const rank = (bill: SetupBill) => order.get(rootOf(bill.lineId) ?? '') ?? 999;
  return bills.sort((a, b) => rank(a) - rank(b) || Number(b.amount) - Number(a.amount));
}

const MANUAL_BILL_PARENTS: Record<string, { cadence: BillCadence; varies?: boolean }> = {
  Mortgage: { cadence: 'monthly' },
  Rent: { cadence: 'fortnightly' },
  Utilities: { cadence: 'bimonthly', varies: true },
  Insurance: { cadence: 'monthly' },
  Subscriptions: { cadence: 'monthly' },
};

/** Without history: one bill per bill-type category the user kept. */
export function billsFromCategories(cats: readonly SetupCat[], today: string): SetupBill[] {
  const active = activeCats(cats);
  const bills: SetupBill[] = [];
  for (const parent of active.filter((cat) => !cat.parentId && MANUAL_BILL_PARENTS[cat.name])) {
    const preset = MANUAL_BILL_PARENTS[parent.name]!;
    const children = active.filter((cat) => cat.parentId === parent.id);
    for (const item of children.length > 0 ? children : [parent]) {
      const rates = item.name === 'Rates';
      bills.push({
        id: newId(),
        name: item.name,
        amount: '',
        cadence: rates ? 'quarterly' : preset.cadence,
        nextDue: today,
        varies: Boolean(preset.varies) && !rates,
        directDebit: true,
        lineId: item.id,
      });
    }
  }
  return bills;
}

/**
 * Gives every bill a line of its own. A bill alone on a leaf category takes that line;
 * bills sharing a category (Netflix + Disney+ under Streaming) become subcategories.
 * Returns the new state; shop sorts follow the bill to its new line.
 */
export function resolveBills(state: SetupState): SetupState {
  let cats = [...state.cats];
  const assign = { ...state.assign };
  const amounts = { ...state.amounts };
  const active = () => activeCats(cats);
  const byLine = new Map<string, SetupBill[]>();
  for (const bill of state.bills) {
    const key = bill.lineId && active().some((cat) => cat.id === bill.lineId) ? bill.lineId : '';
    byLine.set(key, [...(byLine.get(key) ?? []), bill]);
  }
  const bills: SetupBill[] = [];
  for (const [lineId, group] of byLine) {
    const line = cats.find((cat) => cat.id === lineId);
    const hasChildren = Boolean(line && active().some((cat) => cat.parentId === line.id));
    if (line && group.length === 1 && !hasChildren) {
      bills.push(group[0]!);
      continue;
    }
    for (const bill of group) {
      const name = bill.name.trim() || 'Bill';
      const parentId = line ? line.parentId ?? line.id : null;
      let own = cats.find(
        (cat) => cat.on && cat.parentId === parentId && cat.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (!own) {
        own = { id: newId(), name, parentId, on: true };
        cats = [...cats, own];
      }
      if (bill.shopId) assign[bill.shopId] = own.id;
      bills.push({ ...bill, lineId: own.id });
    }
  }
  for (const bill of bills) if (bill.lineId && bill.amount.trim()) amounts[bill.lineId] = bill.amount;
  return { ...state, cats, assign, amounts, bills };
}

export function billForLine(bills: readonly SetupBill[], lineId: string): SetupBill | undefined {
  return bills.find((bill) => bill.lineId === lineId);
}

// ---------------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------------

function cadenceColumnsFor(bill: SetupBill): Pick<BudgetLineDraft, 'cadence' | 'anchorMonth' | 'repeatCycle' | 'repeatAnchorDate'> {
  if (bill.cadence === 'weekly' || bill.cadence === 'fortnightly' || bill.cadence === 'four_weekly') {
    return { cadence: 'monthly', anchorMonth: 1, repeatCycle: bill.cadence, repeatAnchorDate: bill.nextDue };
  }
  const cadence: FinanceBudgetLineCadence = bill.cadence;
  return { cadence, anchorMonth: Number(bill.nextDue.slice(5, 7)) || 1, repeatCycle: null, repeatAnchorDate: null };
}

/** Suggested amounts from sorted history (per pay for income, per month for spending). */
export function suggestAmounts(
  state: SetupState,
  txns: readonly HistoryTxn[] | null,
  view: SortView | null,
): { amounts: Record<string, string>; payers: SetupPayer[]; averages: Record<string, number> } {
  const amounts = { ...state.amounts };
  const averages: Record<string, number> = {};
  let payers = state.payers;
  if (txns && view && state.history) {
    const lines = wizardLines(state);
    const rows = suggestedLineAmounts({
      txns,
      lineIdFor: (txn) => txnTarget(view, state.txnAssign, txn),
      lines,
      from: state.history.from,
      to: state.history.to,
    });
    for (const row of rows) {
      averages[row.lineId] = row.average;
      if (!amounts[row.lineId]?.trim() && !billForLine(state.bills, row.lineId)) {
        amounts[row.lineId] = String(row.suggested);
      }
    }
    payers = state.payers.map((payer) => {
      const monthly = averages[payer.id];
      if (payer.amount.trim() || !monthly) return payer;
      return { ...payer, amount: String(Math.round(monthly / (repeatsPerYear(payer.cycle) / 12))) };
    });
  }
  return { amounts, payers, averages };
}

// ---------------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------------

function leftoverName(state: SetupState): string {
  // Both choices are leftover sinks (not funded savings). Buffer keeps a softer label.
  return state.leftover === 'buffer' ? 'Buffer' : SURPLUS_CAPTURE_NAME;
}

/** The budget lines the wizard saves. Parents with subcategories carry no amount of their own. */
export function setupDrafts(state: SetupState): BudgetLineDraft[] {
  const drafts: BudgetLineDraft[] = state.payers.map((payer) => ({
    id: payer.id,
    kind: 'income',
    name: payerLineName(payer, state.payers),
    planned: payer.amount,
    cadence: 'monthly',
    anchorMonth: 1,
    parentId: null,
    repeatCycle: payer.cycle,
    repeatAnchorDate: payer.nextPay,
    amountVaries: false,
  }));
  drafts.push({
    id: state.sundryId || newId(),
    kind: 'income',
    name: SUNDRY_INCOME_NAME,
    planned: '0',
    cadence: 'monthly',
    anchorMonth: 1,
    parentId: null,
    amountVaries: false,
  });
  const active = activeCats(state.cats);
  const parents = new Set(active.filter((cat) => cat.parentId).map((cat) => cat.parentId!));
  for (const cat of active) {
    const bill = billForLine(state.bills, cat.id);
    const capture = Boolean(cat.captureSurplus);
    drafts.push({
      id: cat.id,
      kind: 'expense',
      name: capture ? leftoverName(state) : cat.name,
      planned: parents.has(cat.id) || capture ? '0' : state.amounts[cat.id] ?? '0',
      parentId: cat.parentId,
      captureSurplus: capture,
      autoApply: bill ? bill.directDebit : false,
      amountVaries: bill ? bill.varies : false,
      isBill: Boolean(bill),
      ...(bill ? cadenceColumnsFor(bill) : { cadence: 'monthly', anchorMonth: 1, repeatCycle: null, repeatAnchorDate: null }),
    });
  }
  if (!active.some((cat) => cat.captureSurplus)) {
    drafts.push({ id: newId(), kind: 'expense', name: leftoverName(state), planned: '0', parentId: null, captureSurplus: true });
  }
  return drafts;
}

type PreviewLine = Pick<FinanceBudgetLine, 'planned' | 'cadence' | 'anchorMonth' | 'repeatCycle' | 'repeatAnchorDate'> & {
  kind: 'income' | 'expense';
  leaf: boolean;
  capture: boolean;
};

function previewLines(state: SetupState): PreviewLine[] {
  const drafts = setupDrafts(state);
  const parents = new Set(drafts.filter((draft) => draft.parentId).map((draft) => draft.parentId!));
  return drafts.map((draft) => ({
    kind: draft.kind,
    planned: Math.max(0, parseMoney(draft.planned) ?? 0),
    cadence: draft.cadence ?? 'monthly',
    anchorMonth: draft.anchorMonth ?? 1,
    repeatCycle: draft.repeatCycle ?? null,
    repeatAnchorDate: draft.repeatAnchorDate ?? null,
    leaf: !parents.has(draft.id ?? ''),
    capture: Boolean(draft.captureSurplus),
  }));
}

export function setupTotals(state: SetupState): { income: number; spending: number } {
  let income = 0;
  let spending = 0;
  for (const line of previewLines(state)) {
    if (!line.leaf || line.capture) continue;
    const monthly = lineMonthlyAverage(line);
    if (line.kind === 'income') income += monthly;
    else spending += monthly;
  }
  return { income: Math.round(income), spending: Math.round(spending) };
}

export type MonthBar = { monthStart: string; label: string; spending: number; high: boolean };

/** Planned spending for each of the next 12 months; bill-heavy months stand out. */
export function nextTwelveMonths(state: SetupState, now = new Date()): MonthBar[] {
  const lines = previewLines(state).filter((line) => line.leaf && !line.capture && line.kind === 'expense');
  const names = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const bars: MonthBar[] = [];
  for (let i = 0; i < 12; i += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const monthStart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
    const spending = lines.reduce((sum, line) => sum + plannedForMonth(line, monthStart), 0);
    bars.push({ monthStart, label: names[date.getMonth()]!, spending, high: false });
  }
  const average = bars.reduce((sum, bar) => sum + bar.spending, 0) / bars.length;
  return bars.map((bar) => ({ ...bar, high: bar.spending > average * 1.08 }));
}

export function isRepeatCycle(value: string): value is RepeatCycle {
  return (REPEAT_CYCLES as readonly string[]).includes(value);
}

export function money(value: number, currency: string, cents = false): string {
  try {
    return new Intl.NumberFormat('en-AU', {
      style: 'currency',
      currency,
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: cents ? 2 : 0,
    }).format(value);
  } catch {
    return `$${value.toFixed(cents ? 2 : 0)}`;
  }
}

/** Typical monthly cost of one line, from its amount and (if it's a bill) its cycle. */
export function lineMonthly(state: SetupState, lineId: string): number {
  const planned = Math.max(0, parseMoney(state.amounts[lineId]) ?? 0);
  const bill = billForLine(state.bills, lineId);
  if (!bill) return planned;
  const columns = cadenceColumnsFor(bill);
  return lineMonthlyAverage({
    planned,
    cadence: columns.cadence ?? 'monthly',
    anchorMonth: columns.anchorMonth ?? 1,
    repeatCycle: columns.repeatCycle ?? null,
    repeatAnchorDate: columns.repeatAnchorDate ?? null,
  });
}

export function isDayCycle(cadence: BillCadence): boolean {
  return cadence === 'weekly' || cadence === 'fortnightly' || cadence === 'four_weekly';
}
