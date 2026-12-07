/**
 * Edit budget: plain helpers over the saved budget lines. Each section edits a copy of
 * the lines and saves only what changed.
 */
import {
  lineMonthlyAverage,
  looksLikeSundryIncomeName,
  monthStartIso,
  SURPLUS_ALLOCATE_MERCHANT_KEY,
  SURPLUS_CAPTURE_NAME,
  type FinanceBudgetLine,
  type FinanceBudgetTxn,
  type RepeatCycle,
} from '@kinexus/domain';

import {
  answersKey,
  initialSetupState,
  isDayCycle,
  newId,
  todayIso,
  type BillCadence,
  type SetupState,
  type WizardLine,
} from '../setup/setup-model';

export type EditSection = 'hub' | 'income' | 'categories' | 'bills' | 'amounts' | 'shops' | 'leftover';

export const SECTION_TITLES: Record<EditSection, string> = {
  hub: 'Edit budget',
  income: 'Income',
  categories: 'Categories',
  bills: 'Bills',
  amounts: 'Amounts',
  shops: 'Shops',
  leftover: 'Leftover',
};

export function cloneLines(lines: readonly FinanceBudgetLine[]): FinanceBudgetLine[] {
  return lines.map((line) => ({ ...line }));
}

const COMPARE_KEYS: (keyof FinanceBudgetLine)[] = [
  'kind',
  'name',
  'planned',
  'position',
  'cadence',
  'anchorMonth',
  'parentId',
  'autoApply',
  'captureSurplus',
  'repeatCycle',
  'repeatAnchorDate',
  'amountVaries',
  'isBill',
];

function same(a: FinanceBudgetLine, b: FinanceBudgetLine): boolean {
  return COMPARE_KEYS.every((key) => (a[key] ?? null) === (b[key] ?? null));
}

/** What to write: new or changed lines, and removed ids (subcategories of removed parents go with them). */
export function lineDiff(
  original: readonly FinanceBudgetLine[],
  draft: readonly FinanceBudgetLine[],
): { upserts: FinanceBudgetLine[]; deletes: string[] } {
  const before = new Map(original.map((line) => [line.id, line]));
  const kept = new Set(draft.map((line) => line.id));
  const upserts = draft.filter((line) => {
    const prior = before.get(line.id);
    return !prior || !same(prior, line);
  });
  const removed = original.filter((line) => !kept.has(line.id));
  const removedIds = new Set(removed.map((line) => line.id));
  const deletes = removed.filter((line) => !line.parentId || !removedIds.has(line.parentId)).map((line) => line.id);
  return { upserts, deletes };
}

export function isDirty(original: readonly FinanceBudgetLine[], draft: readonly FinanceBudgetLine[]): boolean {
  const diff = lineDiff(original, draft);
  return diff.upserts.length > 0 || diff.deletes.length > 0;
}

export function newLine(
  base: Pick<FinanceBudgetLine, 'householdId' | 'budgetId'>,
  lines: readonly FinanceBudgetLine[],
  input: { kind: 'income' | 'expense'; name: string; parentId?: string | null },
): FinanceBudgetLine {
  const siblings = lines.filter((line) => line.kind === input.kind && (line.parentId ?? null) === (input.parentId ?? null));
  return {
    id: newId(),
    householdId: base.householdId,
    budgetId: base.budgetId,
    kind: input.kind,
    name: input.name,
    planned: 0,
    spent: 0,
    position: siblings.reduce((max, line) => Math.max(max, line.position), -1) + 1,
    cadence: 'monthly',
    anchorMonth: 1,
    parentId: input.parentId ?? null,
    autoApply: false,
    autoAppliedMonth: null,
    captureSurplus: false,
    repeatCycle: null,
    repeatAnchorDate: null,
    amountVaries: false,
    isBill: false,
  };
}

export function byPosition(a: FinanceBudgetLine, b: FinanceBudgetLine): number {
  return a.position - b.position || a.name.localeCompare(b.name);
}

export function topLevel(lines: readonly FinanceBudgetLine[], kind: 'income' | 'expense'): FinanceBudgetLine[] {
  return lines.filter((line) => line.kind === kind && !line.parentId && !line.captureSurplus).sort(byPosition);
}

export function childrenOf(lines: readonly FinanceBudgetLine[], parentId: string): FinanceBudgetLine[] {
  return lines.filter((line) => line.parentId === parentId).sort(byPosition);
}

/** Lines that carry their own amount: expense leaves, excluding the leftover line. */
export function leafExpenses(lines: readonly FinanceBudgetLine[]): FinanceBudgetLine[] {
  const parents = new Set(lines.filter((line) => line.parentId).map((line) => line.parentId!));
  return lines.filter((line) => line.kind === 'expense' && !line.captureSurplus && !parents.has(line.id));
}

export function monthly(line: FinanceBudgetLine): number {
  return lineMonthlyAverage(line);
}

export function budgetSummary(lines: readonly FinanceBudgetLine[]): { income: number; spending: number; left: number } {
  const income = lines.filter((line) => line.kind === 'income' && !line.parentId).reduce((sum, line) => sum + monthly(line), 0);
  const spending = leafExpenses(lines).reduce((sum, line) => sum + monthly(line), 0);
  return { income: Math.round(income), spending: Math.round(spending), left: Math.round(income - spending) };
}

function shiftMonth(monthStart: string, delta: number): string {
  const [y, m] = monthStart.split('-').map(Number);
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1 + delta, 1));
  return date.toISOString().slice(0, 10);
}

/** Average spend (or income) a month per line over the last three full months. Empty until there's history. */
export function spendAverages(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  now = new Date(),
): Map<string, number> {
  const thisMonth = monthStartIso(now);
  const from = shiftMonth(thisMonth, -3);
  const kind = new Map(lines.map((line) => [line.id, line.kind]));
  const parentOf = new Map(lines.map((line) => [line.id, line.parentId]));
  const relevant = txns.filter((txn) => !txn.ignored && txn.lineId && txn.merchantKey !== SURPLUS_ALLOCATE_MERCHANT_KEY);
  if (!relevant.some((txn) => txn.date < thisMonth)) return new Map();
  const sums = new Map<string, number>();
  for (const txn of relevant) {
    if (txn.date < from || txn.date >= thisMonth) continue;
    const lineKind = kind.get(txn.lineId!);
    if (!lineKind) continue;
    const value = lineKind === 'income' ? txn.amount : -txn.amount;
    sums.set(txn.lineId!, (sums.get(txn.lineId!) ?? 0) + value);
    const parent = parentOf.get(txn.lineId!);
    if (parent) sums.set(parent, (sums.get(parent) ?? 0) + value);
  }
  const out = new Map<string, number>();
  for (const [id, sum] of sums) out.set(id, Math.max(0, Math.round(sum / 3)));
  return out;
}

/** Money spent on a line (and its subcategories) this month. */
export function spentThisMonth(lines: readonly FinanceBudgetLine[], txns: readonly FinanceBudgetTxn[], lineId: string, now = new Date()): number {
  const ids = new Set([lineId, ...lines.filter((line) => line.parentId === lineId).map((line) => line.id)]);
  const thisMonth = monthStartIso(now);
  return Math.round(
    txns
      .filter((txn) => !txn.ignored && txn.lineId && ids.has(txn.lineId) && txn.date >= thisMonth && txn.merchantKey !== SURPLUS_ALLOCATE_MERCHANT_KEY)
      .reduce((sum, txn) => sum - txn.amount, 0),
  );
}

export function hasEntries(txns: readonly FinanceBudgetTxn[], lines: readonly FinanceBudgetLine[], lineId: string): boolean {
  const ids = new Set([lineId, ...lines.filter((line) => line.parentId === lineId).map((line) => line.id)]);
  return txns.some((txn) => txn.lineId && ids.has(txn.lineId));
}

// ---------------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------------

export function billCadence(line: FinanceBudgetLine): BillCadence {
  const cycle = line.repeatCycle;
  if (cycle === 'weekly' || cycle === 'fortnightly' || cycle === 'four_weekly') return cycle;
  return line.cadence;
}

/** Next due date shown for a bill: its anchor date for day cycles, the next due month otherwise. */
export function billNextDue(line: FinanceBudgetLine, now = new Date()): string {
  if (line.repeatAnchorDate && isDayCycle(billCadence(line))) return line.repeatAnchorDate;
  const step = { monthly: 1, bimonthly: 2, quarterly: 3, half_yearly: 6, yearly: 12 }[line.cadence] ?? 1;
  const thisMonth = now.getMonth() + 1;
  for (let i = 0; i < 12; i += 1) {
    const month = ((thisMonth - 1 + i) % 12) + 1;
    if ((((month - line.anchorMonth) % step) + step) % step === 0) {
      const year = now.getFullYear() + (thisMonth - 1 + i >= 12 ? 1 : 0);
      return `${year}-${String(month).padStart(2, '0')}-01`;
    }
  }
  return todayIso(now);
}

export function withBillCadence(line: FinanceBudgetLine, cadence: BillCadence, nextDue: string): FinanceBudgetLine {
  if (isDayCycle(cadence)) {
    return { ...line, cadence: 'monthly', anchorMonth: 1, repeatCycle: cadence as RepeatCycle, repeatAnchorDate: nextDue };
  }
  return { ...line, cadence: cadence as FinanceBudgetLine['cadence'], anchorMonth: Number(nextDue.slice(5, 7)) || 1, repeatCycle: null, repeatAnchorDate: null };
}

/** Stop treating a line as a bill: monthly, its typical monthly amount, nothing posted automatically. */
export function unbill(line: FinanceBudgetLine): FinanceBudgetLine {
  return {
    ...line,
    planned: Math.round(monthly(line)),
    cadence: 'monthly',
    anchorMonth: 1,
    repeatCycle: null,
    repeatAnchorDate: null,
    autoApply: false,
    amountVaries: false,
    isBill: false,
  };
}

export function makeBill(line: FinanceBudgetLine): FinanceBudgetLine {
  return { ...line, isBill: true, autoApply: true };
}

export function pickerLines(lines: readonly FinanceBudgetLine[]): WizardLine[] {
  return lines.map((line) => ({ id: line.id, name: line.name, kind: line.kind, parentId: line.parentId, capture: line.captureSurplus }));
}

export function leftoverChoice(lines: readonly FinanceBudgetLine[]): 'savings' | 'buffer' {
  const capture = lines.find((line) => line.captureSurplus);
  return capture && capture.name.trim().toLowerCase() === 'buffer' ? 'buffer' : 'savings';
}

export function leftoverName(choice: 'savings' | 'buffer'): string {
  return choice === 'buffer' ? 'Buffer' : SURPLUS_CAPTURE_NAME;
}

// ---------------------------------------------------------------------------------
// Redo setup: start the wizard from what's already there
// ---------------------------------------------------------------------------------

export function setupStateFromLines(lines: readonly FinanceBudgetLine[], now = new Date()): SetupState {
  const base = initialSetupState(now);
  const income = topLevel(lines, 'income');
  const sundry = income.find((line) => looksLikeSundryIncomeName(line.name));
  const payers = income
    .filter((line) => !looksLikeSundryIncomeName(line.name))
    .map((line) => ({
      id: line.id,
      name: line.name,
      cycle: (line.repeatCycle ?? 'monthly') as RepeatCycle,
      nextPay: line.repeatAnchorDate ?? todayIso(now),
      amount: line.planned ? String(line.planned) : '',
    }));
  const expenses = lines.filter((line) => line.kind === 'expense').sort(byPosition);
  const cats = [
    ...expenses.filter((line) => !line.parentId),
    ...expenses.filter((line) => line.parentId),
  ].map((line) => ({ id: line.id, name: line.name, parentId: line.parentId, on: true, captureSurplus: line.captureSurplus || undefined }));
  const bills = expenses
    .filter((line) => line.isBill)
    .map((line) => ({
      id: newId(),
      name: line.name,
      amount: line.planned ? String(line.planned) : '',
      cadence: billCadence(line),
      nextDue: billNextDue(line, now),
      varies: Boolean(line.amountVaries),
      directDebit: line.autoApply,
      lineId: line.id,
    }));
  const amounts: Record<string, string> = {};
  for (const line of expenses) if (line.planned > 0) amounts[line.id] = String(line.planned);
  return {
    ...base,
    payers: payers.length > 0 ? payers : base.payers,
    sundryId: sundry?.id ?? base.sundryId,
    cats,
    catsFor: answersKey(base.answers),
    source: 'manual',
    billsBuilt: true,
    bills,
    amountsBuilt: true,
    amounts,
    leftover: leftoverChoice(lines),
  };
}
