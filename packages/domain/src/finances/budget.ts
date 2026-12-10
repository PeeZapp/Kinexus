import { roundMoney } from '../stash/money';
import {
  BUDGET_CADENCES,
  type FinanceBudgetLine,
  type FinanceBudgetLineCadence,
  type FinanceBudgetLineKind,
  type FinanceBudgetTotals,
  type FinanceBudgetTxn,
  type FinanceBudgetTxnSource,
} from './types';
import { normalizeRepeatCycle, repeatCountInMonth, repeatMonthlyAverage } from './repeat-cycle';

export { BUDGET_CADENCES };
export type { FinanceBudgetLineCadence };

export const MONTH_LONG_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const DEFAULT_INCOME_LINES = ['Salary', 'Sundry income'] as const;
export const SUNDRY_INCOME_NAME = 'Sundry income';
export const LEGACY_OTHER_INCOME_NAME = 'Other income';
export const DEFAULT_EXPENSE_LINES = [
  'Housing',
  'Groceries',
  'Transport',
  'Utilities',
  'Insurance',
  'Healthcare',
  'Childcare',
  'Entertainment',
  'Subscriptions',
  'Savings',
  'Other',
] as const;

/** Default label for month leftover (not a funded savings category). */
export const SURPLUS_CAPTURE_NAME = 'Leftover';
export const LEGACY_SURPLUS_CAPTURE_NAMES = ['Savings & Investments', 'Savings and Investments', 'Buffer'] as const;

export type DefaultBudgetSeed = {
  kind: FinanceBudgetLineKind;
  name: string;
  position: number;
  captureSurplus?: boolean;
};

export const DEFAULT_BUDGET_SEED: readonly DefaultBudgetSeed[] = [
  ...DEFAULT_INCOME_LINES.map((name, index) => ({ kind: 'income' as const, name, position: index })),
  ...DEFAULT_EXPENSE_LINES.map((name, index) => ({
    kind: 'expense' as const,
    name,
    position: DEFAULT_INCOME_LINES.length + index,
    captureSurplus: false as const,
  })),
  {
    kind: 'expense' as const,
    name: SURPLUS_CAPTURE_NAME,
    position: DEFAULT_INCOME_LINES.length + DEFAULT_EXPENSE_LINES.length,
    captureSurplus: true,
  },
];

const MONTH_START = /^(\d{4})-(\d{2})-01$/;

export function monthStartIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function isMonthStart(value: string | null | undefined): boolean {
  return Boolean(value && MONTH_START.test(value));
}

export function shiftMonth(monthStart: string, delta: number): string {
  const match = MONTH_START.exec(monthStart);
  if (!match) return monthStartIso();
  const year = Number(match[1]);
  const month = Number(match[2]);
  return monthStartIso(new Date(year, month - 1 + delta, 1));
}

export function monthLabel(monthStart: string): string {
  const match = MONTH_START.exec(monthStart);
  if (!match) return monthStart;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return date.toLocaleString(undefined, { month: 'long', year: 'numeric' });
}

export function isBudgetCadence(value: unknown): value is FinanceBudgetLineCadence {
  return typeof value === 'string' && (BUDGET_CADENCES as readonly string[]).includes(value);
}

export function normalizeBudgetCadence(value: unknown): FinanceBudgetLineCadence {
  return isBudgetCadence(value) ? value : 'monthly';
}

export function normalizeAnchorMonth(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 12) return 1;
  return n;
}

export function calendarMonthNumber(now: Date = new Date()): number {
  return now.getMonth() + 1;
}

export function monthNumber(monthStart: string): number {
  const match = MONTH_START.exec(monthStart);
  return match ? Number(match[2]) : calendarMonthNumber();
}

export type BudgetMonthView = {
  spreadPeriodical?: boolean;
};

export function cadenceInterval(cadence: FinanceBudgetLineCadence): number {
  if (cadence === 'bimonthly') return 2;
  if (cadence === 'quarterly') return 3;
  if (cadence === 'half_yearly') return 6;
  if (cadence === 'yearly') return 12;
  return 1;
}

export function monthlyEquivalent(planned: number, cadence: FinanceBudgetLineCadence): number {
  return roundMoney(Math.max(0, planned) / cadenceInterval(normalizeBudgetCadence(cadence)));
}

export function cadenceDueMonths(cadence: FinanceBudgetLineCadence, anchorMonth: number): number[] {
  const interval = cadenceInterval(normalizeBudgetCadence(cadence));
  const anchor = normalizeAnchorMonth(anchorMonth);
  if (interval === 1) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const months: number[] = [];
  for (let offset = 0; offset < 12; offset += interval) {
    months.push(((anchor - 1 + offset) % 12) + 1);
  }
  return months;
}

export function cadenceHitsMonth(
  cadence: FinanceBudgetLineCadence,
  anchorMonth: number,
  month: number,
): boolean {
  return cadenceDueMonths(cadence, anchorMonth).includes(month);
}

export function isPeriodicalCadence(cadence: FinanceBudgetLineCadence): boolean {
  return normalizeBudgetCadence(cadence) !== 'monthly';
}

export function lineDueInMonth(
  line: Pick<FinanceBudgetLine, 'cadence' | 'anchorMonth'>,
  monthStart: string,
): boolean {
  return cadenceHitsMonth(normalizeBudgetCadence(line.cadence), line.anchorMonth, monthNumber(monthStart));
}

export function lineVisibleInMonth(
  line: Pick<FinanceBudgetLine, 'cadence' | 'anchorMonth' | 'spent' | 'planned'>,
  monthStart: string,
  view?: BudgetMonthView,
): boolean {
  if (view?.spreadPeriodical) return Math.max(0, line.planned) > 0 || Math.max(0, line.spent) > 0;
  return lineDueInMonth(line, monthStart) || Math.max(0, line.spent) > 0;
}

export function periodicalLines(lines: readonly FinanceBudgetLine[]): FinanceBudgetLine[] {
  return lines
    .filter((line) => isPeriodicalCadence(line.cadence))
    .slice()
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.position - b.position || a.name.localeCompare(b.name));
}

type PlannedLine = Pick<FinanceBudgetLine, 'planned' | 'cadence' | 'anchorMonth'> &
  Partial<Pick<FinanceBudgetLine, 'repeatCycle' | 'repeatAnchorDate'>>;

/** The line's date-based repeat, when it has a usable one. */
export function lineRepeat(line: Partial<Pick<FinanceBudgetLine, 'repeatCycle' | 'repeatAnchorDate'>>) {
  const cycle = normalizeRepeatCycle(line.repeatCycle);
  return cycle && line.repeatAnchorDate ? { cycle, anchorDate: line.repeatAnchorDate } : null;
}

/** Typical amount per calendar month, for both calendar cadences and pay/bill cycles. */
export function lineMonthlyAverage(line: PlannedLine): number {
  const repeat = lineRepeat(line);
  if (repeat) return repeatMonthlyAverage(line.planned, repeat.cycle);
  return monthlyEquivalent(line.planned, line.cadence);
}

export function plannedForMonth(
  line: PlannedLine,
  monthStart: string,
  view?: BudgetMonthView,
): number {
  const cadence = normalizeBudgetCadence(line.cadence);
  const planned = Math.max(0, line.planned);
  const repeat = lineRepeat(line);
  if (repeat) {
    // Planned is the amount each time; a fortnightly pay lands 2 or 3 times a month.
    if (view?.spreadPeriodical) return repeatMonthlyAverage(planned, repeat.cycle);
    return roundMoney(planned * repeatCountInMonth(repeat.cycle, repeat.anchorDate, monthStart));
  }
  if (view?.spreadPeriodical && cadence !== 'monthly') return monthlyEquivalent(planned, cadence);
  if (!cadenceHitsMonth(cadence, line.anchorMonth, monthNumber(monthStart))) return 0;
  return roundMoney(planned);
}

export function cadenceLabel(cadence: FinanceBudgetLineCadence): string {
  if (cadence === 'bimonthly') return 'Every 2 months';
  if (cadence === 'quarterly') return 'Quarterly';
  if (cadence === 'half_yearly') return 'Twice a year';
  if (cadence === 'yearly') return 'Yearly';
  return 'Monthly';
}

export function cadenceAmountLabel(cadence: FinanceBudgetLineCadence): string {
  if (cadence === 'bimonthly') return 'Amount every two months';
  if (cadence === 'quarterly') return 'Amount each quarter';
  if (cadence === 'half_yearly') return 'Amount every six months';
  if (cadence === 'yearly') return 'Amount each year';
  return 'Amount each month';
}

export function cadenceDueLabel(cadence: FinanceBudgetLineCadence, anchorMonth: number): string {
  if (normalizeBudgetCadence(cadence) === 'monthly') return 'every month';
  return cadenceDueMonths(cadence, anchorMonth)
    .map((month) => MONTH_LONG_NAMES[month - 1])
    .join(', ');
}

export function linesOfKind(
  lines: readonly FinanceBudgetLine[],
  kind: FinanceBudgetLineKind,
): FinanceBudgetLine[] {
  return lines.filter((line) => line.kind === kind).slice().sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export function parentLineIds(lines: readonly Pick<FinanceBudgetLine, 'parentId'>[]): Set<string> {
  const ids = new Set<string>();
  for (const line of lines) {
    if (line.parentId) ids.add(line.parentId);
  }
  return ids;
}

export function childrenOf(
  lines: readonly FinanceBudgetLine[],
  parentId: string,
): FinanceBudgetLine[] {
  return lines
    .filter((line) => line.parentId === parentId)
    .slice()
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export function hasChildLines(lines: readonly Pick<FinanceBudgetLine, 'parentId'>[], parentId: string): boolean {
  return lines.some((line) => line.parentId === parentId);
}

export function linePathName(
  line: Pick<FinanceBudgetLine, 'id' | 'name' | 'parentId'>,
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'name'>[],
): string {
  if (!line.parentId) return line.name;
  const parent = lines.find((item) => item.id === line.parentId);
  return parent ? `${parent.name} · ${line.name}` : line.name;
}

export function eligibleParentLines(
  lines: readonly FinanceBudgetLine[],
  kind: FinanceBudgetLineKind,
  lineId?: string | null,
): FinanceBudgetLine[] {
  return lines
    .filter((line) => line.kind === kind && !line.parentId && line.id !== lineId)
    .slice()
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export type BudgetLineGroup = {
  parent: FinanceBudgetLine;
  children: FinanceBudgetLine[];
};

export function budgetLineGroups(lines: readonly FinanceBudgetLine[]): BudgetLineGroup[] {
  const ids = new Set(lines.map((line) => line.id));
  const grouped = new Map<string, FinanceBudgetLine[]>();
  for (const line of lines) {
    if (!line.parentId || !ids.has(line.parentId)) continue;
    const current = grouped.get(line.parentId) ?? [];
    current.push(line);
    grouped.set(line.parentId, current);
  }
  return lines
    .filter((line) => !line.parentId || !ids.has(line.parentId))
    .slice()
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
    .map((parent) => ({
      parent,
      children: (grouped.get(parent.id) ?? [])
        .slice()
        .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
    }));
}

export function rollupLine(
  line: FinanceBudgetLine,
  lines: readonly FinanceBudgetLine[],
): Pick<FinanceBudgetLine, 'planned' | 'spent'> {
  const children = childrenOf(lines, line.id);
  if (children.length === 0) return { planned: line.planned, spent: line.spent };
  return {
    planned: roundMoney(children.reduce((sum, child) => sum + Math.max(0, child.planned), 0)),
    spent: roundMoney(Math.max(0, line.spent) + children.reduce((sum, child) => sum + Math.max(0, child.spent), 0)),
  };
}

export function visibleLinesForMonth(
  monthLines: readonly FinanceBudgetLine[],
  monthStart: string,
  view?: BudgetMonthView,
): FinanceBudgetLine[] {
  const visible = new Set<string>();
  for (const line of monthLines) {
    if (lineVisibleInMonth(line, monthStart, view)) visible.add(line.id);
  }
  for (const line of monthLines) {
    if (visible.has(line.id) && line.parentId) visible.add(line.parentId);
  }
  return monthLines.filter((line) => visible.has(line.id));
}

export function deferredPeriodicalLines(
  standing: readonly FinanceBudgetLine[],
  monthLines: readonly FinanceBudgetLine[],
  monthStart: string,
  view?: BudgetMonthView,
): FinanceBudgetLine[] {
  if (view?.spreadPeriodical) return [];
  const visible = new Set(visibleLinesForMonth(monthLines, monthStart, view).map((line) => line.id));
  return periodicalLines(standing).filter((line) => !visible.has(line.id));
}

export const AUTO_APPLY_DESCRIPTION = 'Direct debit';
export const AUTO_APPLY_MERCHANT_KEY = 'DIRECT-DEBIT';
export const SURPLUS_ALLOCATE_DESCRIPTION = 'Surplus allocated';
export const SURPLUS_ALLOCATE_MERCHANT_KEY = 'SURPLUS-ALLOCATION';

export function looksLikeSurplusCaptureName(name: string): boolean {
  const value = name.trim().toLowerCase();
  return (
    value === 'leftover' ||
    value === 'buffer' ||
    value === 'savings' ||
    value === 'savings & investments' ||
    value === 'savings and investments'
  );
}

export function looksLikeSundryIncomeName(name: string): boolean {
  const value = name.trim().toLowerCase();
  return value === 'sundry income' || value === 'other income' || value === 'sundry';
}

/** Income used for month leftover: received money counts even when above the plan. */
export function effectiveIncome(totals: Pick<{ incomePlanned: number; incomeSpent: number }, 'incomePlanned' | 'incomeSpent'>): number {
  return roundMoney(Math.max(totals.incomePlanned, totals.incomeSpent));
}

/** Unspent cash this month after real category spend (capture line already excluded from totals). */
export function monthUnspent(totals: {
  incomePlanned: number;
  incomeSpent: number;
  expenseSpent: number;
}): number {
  return roundMoney(Math.max(0, effectiveIncome(totals) - Math.max(0, totals.expenseSpent)));
}

export function sundryIncomeLine<T extends { kind: FinanceBudgetLineKind; name: string }>(lines: readonly T[]): T | undefined {
  return lines.find((line) => line.kind === 'income' && looksLikeSundryIncomeName(line.name));
}

export type EnsureNamedLineAction =
  | { action: 'rename'; lineId: string; name: string }
  | { action: 'insert'; name: string }
  | null;

/** Rename legacy Other income, or insert Sundry income when missing. */
export function ensureSundryIncomeAction(
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind' | 'name'>[],
): EnsureNamedLineAction {
  const existing = sundryIncomeLine(lines);
  if (!existing) return { action: 'insert', name: SUNDRY_INCOME_NAME };
  if (existing.name !== SUNDRY_INCOME_NAME) return { action: 'rename', lineId: existing.id, name: SUNDRY_INCOME_NAME };
  return null;
}

/** Rename legacy Savings & Investments capture lines to Leftover (Buffer label is kept). */
export function ensureLeftoverCaptureAction(
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind' | 'name' | 'captureSurplus' | 'parentId'>[],
): EnsureNamedLineAction {
  const capture = lines.find((line) => isSurplusCaptureLine(line));
  if (!capture) return { action: 'insert', name: SURPLUS_CAPTURE_NAME };
  const name = capture.name.trim().toLowerCase();
  if (name === 'leftover' || name === 'buffer') return null;
  return { action: 'rename', lineId: capture.id, name: SURPLUS_CAPTURE_NAME };
}

export function isSurplusCaptureLine(line: Pick<FinanceBudgetLine, 'captureSurplus' | 'kind' | 'parentId'>): boolean {
  return Boolean(line.captureSurplus) && line.kind === 'expense' && !line.parentId;
}

export function surplusCaptureLine(lines: readonly FinanceBudgetLine[]): FinanceBudgetLine | undefined {
  return lines.find((line) => isSurplusCaptureLine(line));
}

export function isSurplusAllocateTxn(txn: Pick<FinanceBudgetTxn, 'source' | 'merchantKey' | 'ignored'>): boolean {
  return !txn.ignored && budgetTxnSource(txn) === 'auto' && txn.merchantKey === SURPLUS_ALLOCATE_MERCHANT_KEY;
}

export function budgetTxnSource(
  txn: Pick<FinanceBudgetTxn, 'source' | 'merchantKey'>,
): FinanceBudgetTxnSource {
  if (txn.source === 'import' || txn.source === 'auto') return txn.source;
  if (txn.merchantKey === AUTO_APPLY_MERCHANT_KEY) return 'auto';
  return 'manual';
}

export function isAutoApplyTxn(txn: Pick<FinanceBudgetTxn, 'source' | 'merchantKey' | 'ignored'>): boolean {
  return !txn.ignored && budgetTxnSource(txn) === 'auto';
}

export type AutoApplyDraft = {
  lineId: string;
  amount: number;
  date: string;
  description: string;
  merchantKey: string;
};

export type AutoApplyOptions = {
  /**
   * A live bank feed is connected: real charges arrive from the bank and are matched by
   * shop rules, so nothing is posted at the planned amount.
   */
  bankFeedActive?: boolean;
};

/**
 * Direct-debit spends to post at the planned amount. Only for fixed-amount debits with no
 * bank feed: a varying debit (power, water) waits for the real amount instead.
 */
export function missingAutoApplyTxns(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  monthStart: string,
  now: Date = new Date(),
  options: AutoApplyOptions = {},
): AutoApplyDraft[] {
  if (monthStart > monthStartIso(now)) return [];
  if (options.bankFeedActive) return [];
  const monthTxns = txnsInMonth(txns, monthStart);
  const parents = parentLineIds(lines);
  const drafts: AutoApplyDraft[] = [];
  for (const line of lines) {
    if (!line.autoApply) continue;
    if (line.captureSurplus) continue;
    if (line.amountVaries) continue;
    if (parents.has(line.id)) continue;
    const planned = plannedForMonth(line, monthStart);
    if (planned <= 0) continue;
    if (line.autoAppliedMonth === monthStart) continue;
    const already = monthTxns.some((txn) => txn.lineId === line.id && isAutoApplyTxn(txn));
    if (already) continue;
    drafts.push({
      lineId: line.id,
      amount: planned,
      date: monthStart,
      description: AUTO_APPLY_DESCRIPTION,
      merchantKey: AUTO_APPLY_MERCHANT_KEY,
    });
  }
  return drafts;
}

export type DueBillStatus = {
  lineId: string;
  /** The planned amount, shown as "≈ $x expected" until the real charge lands. */
  expected: number;
  paid: boolean;
  /** No bank feed and the amount varies: ask the user for the real amount. */
  needsAmount: boolean;
};

/**
 * Direct debits due this month and whether each has been charged yet. Varying debits are
 * never auto-posted, so they show as expected (bank feed) or ask for the amount (no feed).
 */
export function dueDirectDebits(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  monthStart: string,
  options: AutoApplyOptions = {},
): DueBillStatus[] {
  const parents = parentLineIds(lines);
  const monthTxns = txnsInMonth(txns, monthStart);
  const out: DueBillStatus[] = [];
  for (const line of lines) {
    if (!line.autoApply || line.captureSurplus || parents.has(line.id)) continue;
    const expected = plannedForMonth(line, monthStart);
    if (expected <= 0) continue;
    const paid = monthTxns.some((txn) => !txn.ignored && txn.lineId === line.id);
    out.push({
      lineId: line.id,
      expected,
      paid,
      needsAmount: !paid && Boolean(line.amountVaries) && !options.bankFeedActive,
    });
  }
  return out;
}

export function budgetTotals(lines: readonly FinanceBudgetLine[]): FinanceBudgetTotals {
  const parents = parentLineIds(lines);
  let incomePlanned = 0;
  let incomeSpent = 0;
  let expensePlanned = 0;
  let expenseSpent = 0;
  for (const line of lines) {
    if (isSurplusCaptureLine(line)) continue;
    const planned = parents.has(line.id) ? 0 : Math.max(0, line.planned);
    const spent = Math.max(0, line.spent);
    if (line.kind === 'income') {
      incomePlanned += planned;
      incomeSpent += spent;
    } else {
      expensePlanned += planned;
      expenseSpent += spent;
    }
  }
  const expenseProgress = expensePlanned > 0 ? Math.min(1, expenseSpent / expensePlanned) : expenseSpent > 0 ? 1 : 0;
  return {
    incomePlanned: roundMoney(incomePlanned),
    incomeSpent: roundMoney(incomeSpent),
    expensePlanned: roundMoney(expensePlanned),
    expenseSpent: roundMoney(expenseSpent),
    leftoverPlanned: roundMoney(incomePlanned - expensePlanned),
    leftoverActual: roundMoney(incomeSpent - expenseSpent),
    expenseProgress,
  };
}

/** @deprecated Leftover is shown on the month card; kept for tests that compute the same figure. */
export function surplusToAllocate(
  monthLines: readonly FinanceBudgetLine[],
  monthTxns: readonly FinanceBudgetTxn[],
  sinkId: string,
): number {
  const totals = budgetTotals(monthLines);
  const otherSink = monthTxns.reduce((sum, txn) => {
    if (txn.ignored || txn.lineId !== sinkId || isSurplusAllocateTxn(txn)) return sum;
    return sum + Math.abs(txn.amount);
  }, 0);
  return roundMoney(Math.max(0, effectiveIncome(totals) - totals.expenseSpent - otherSink));
}

export type SurplusAllocateAction = {
  lineId: string;
  monthStart: string;
  amount: number;
  txnId?: string;
  action: 'insert' | 'update' | 'delete';
};

/**
 * Only deletes legacy auto “Surplus allocated” rows. Leftover is computed for the month card
 * and must not be stored as a fake spend against Savings / Leftover.
 */
export function surplusAllocateActions(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  _now: Date = new Date(),
): SurplusAllocateAction[] {
  const sinkIds = new Set(lines.filter((line) => isSurplusCaptureLine(line)).map((line) => line.id));
  const actions: SurplusAllocateAction[] = [];
  for (const txn of txns) {
    if (!isSurplusAllocateTxn(txn)) continue;
    if (txn.lineId && sinkIds.size > 0 && !sinkIds.has(txn.lineId)) continue;
    actions.push({
      lineId: txn.lineId ?? '',
      monthStart: txn.date.length >= 7 ? `${txn.date.slice(0, 7)}-01` : monthStartIso(),
      amount: 0,
      txnId: txn.id,
      action: 'delete',
    });
  }
  return actions;
}

export function lineRemaining(line: Pick<FinanceBudgetLine, 'planned' | 'spent'>): number {
  return roundMoney(Math.max(0, line.planned) - Math.max(0, line.spent));
}

export function lineProgress(line: Pick<FinanceBudgetLine, 'planned' | 'spent'>): number {
  const planned = Math.max(0, line.planned);
  const spent = Math.max(0, line.spent);
  if (planned <= 0) return spent > 0 ? 1 : 0;
  return Math.min(1, spent / planned);
}

export type SpendStatus = {
  budget: number;
  spent: number;
  over: boolean;
  overBy: number;
  left: number;
};

export function spendStatus(planned: number, spent: number): SpendStatus {
  const budget = Math.max(0, planned);
  const actual = Math.max(0, spent);
  return {
    budget,
    spent: actual,
    over: actual > budget && budget > 0,
    overBy: roundMoney(Math.max(0, actual - budget)),
    left: roundMoney(Math.max(0, budget - actual)),
  };
}

/** Calendar pace buffer so day-1 noise does not flicker amber. */
export const BUDGET_PACE_BUFFER = 1.05;

export type BudgetPaceLevel = 'green' | 'amber' | 'red';

export type BudgetPaceHealth = {
  level: BudgetPaceLevel;
  label: 'On pace' | 'Ahead of pace' | 'Over budget' | 'Settled' | 'On budget';
};

/** How far through `monthStart` we are as of `asOf` (past months = 1, future ≈ day 1). */
export function monthPaceFraction(monthStart: string, asOf: Date = new Date()): number {
  if (!isMonthStart(monthStart)) return 1;
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7));
  const daysInMonth = new Date(year, month, 0).getDate();
  const min = 1 / daysInMonth;
  const asOfYear = asOf.getFullYear();
  const asOfMonth = asOf.getMonth() + 1;
  if (asOfYear < year || (asOfYear === year && asOfMonth < month)) return min;
  if (asOfYear > year || (asOfYear === year && asOfMonth > month)) return 1;
  return Math.min(1, Math.max(min, asOf.getDate() / daysInMonth));
}

function pacedHealth(planned: number, spent: number, timeUsed: number): BudgetPaceHealth {
  const budget = Math.max(0, planned);
  const actual = Math.max(0, spent);
  if (budget > 0 && actual > budget) return { level: 'red', label: 'Over budget' };
  if (budget <= 0 && actual > 0) return { level: 'red', label: 'Over budget' };
  const spendUsed = budget > 0 ? actual / budget : 0;
  const pace = spendUsed / timeUsed;
  if (pace > BUDGET_PACE_BUFFER) return { level: 'amber', label: 'Ahead of pace' };
  return { level: 'green', label: 'On pace' };
}

function billHealth(planned: number, spent: number): BudgetPaceHealth {
  const budget = Math.max(0, planned);
  const actual = Math.max(0, spent);
  if (budget > 0 && actual > budget) return { level: 'red', label: 'Over budget' };
  if (budget <= 0 && actual > 0) return { level: 'red', label: 'Over budget' };
  if (actual > 0) return { level: 'green', label: 'Settled' };
  return { level: 'green', label: 'On budget' };
}

/**
 * Pace light for one expense line (or a rolled parent). Bills ignore the calendar;
 * everyday categories compare spend% to day-of-month%.
 */
export function budgetPaceHealth(
  line: Pick<FinanceBudgetLine, 'kind' | 'planned' | 'spent'> &
    Partial<Pick<FinanceBudgetLine, 'isBill' | 'captureSurplus'>>,
  opts: { monthStart: string; asOf?: Date },
): BudgetPaceHealth | null {
  if (line.kind !== 'expense' || line.captureSurplus) return null;
  const planned = Math.max(0, line.planned);
  const spent = Math.max(0, line.spent);
  if (planned <= 0 && spent <= 0) return null;
  if (line.isBill) return billHealth(planned, spent);
  return pacedHealth(planned, spent, monthPaceFraction(opts.monthStart, opts.asOf));
}

/**
 * Month HUD light: paced expenses drive green/amber; any over-budget bill or paced
 * overspend is red. Settled bills do not pull the month amber.
 */
export function monthBudgetPaceHealth(
  lines: readonly FinanceBudgetLine[],
  opts: { monthStart: string; asOf?: Date },
): BudgetPaceHealth | null {
  const parents = parentLineIds(lines);
  let pacedPlanned = 0;
  let pacedSpent = 0;
  let billOver = false;
  let billSignal = false;

  for (const line of lines) {
    if (line.kind !== 'expense' || isSurplusCaptureLine(line)) continue;
    const planned = parents.has(line.id) ? 0 : Math.max(0, line.planned);
    const spent = Math.max(0, line.spent);
    if (planned <= 0 && spent <= 0) continue;

    if (line.isBill) {
      billSignal = true;
      if ((planned > 0 && spent > planned) || (planned <= 0 && spent > 0)) billOver = true;
      continue;
    }

    pacedPlanned += planned;
    pacedSpent += spent;
  }

  pacedPlanned = roundMoney(pacedPlanned);
  pacedSpent = roundMoney(pacedSpent);

  if (billOver) return { level: 'red', label: 'Over budget' };
  if (pacedPlanned > 0 || pacedSpent > 0) {
    return pacedHealth(pacedPlanned, pacedSpent, monthPaceFraction(opts.monthStart, opts.asOf));
  }
  if (billSignal) return { level: 'green', label: 'Settled' };
  return null;
}

export function nextLinePosition(lines: readonly FinanceBudgetLine[], kind: FinanceBudgetLineKind): number {
  const same = lines.filter((line) => line.kind === kind);
  if (same.length === 0) return kind === 'income' ? 0 : DEFAULT_INCOME_LINES.length;
  return Math.max(...same.map((line) => line.position)) + 1;
}

export function siblingBudgetLines(
  lines: readonly FinanceBudgetLine[],
  line: Pick<FinanceBudgetLine, 'id' | 'kind' | 'parentId'>,
): FinanceBudgetLine[] {
  return lines
    .filter((item) => item.kind === line.kind && (item.parentId ?? null) === (line.parentId ?? null))
    .slice()
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export type BudgetLinePosition = {
  id: string;
  position: number;
};

export function movedBudgetLinePositions(
  lines: readonly FinanceBudgetLine[],
  id: string,
  direction: -1 | 1,
  amongIds?: readonly string[],
): BudgetLinePosition[] {
  const current = lines.find((line) => line.id === id);
  if (!current || (direction !== -1 && direction !== 1)) return [];
  const siblings = siblingBudgetLines(lines, current);
  const allowed = amongIds ? new Set(amongIds) : null;
  const movable = siblings
    .map((line, index) => ({ line, index }))
    .filter((item) => !allowed || allowed.has(item.line.id));
  const from = movable.findIndex((item) => item.line.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= movable.length) return [];
  const next = siblings.slice();
  const fromIndex = movable[from]!.index;
  const toIndex = movable[to]!.index;
  const swap = next[fromIndex]!;
  next[fromIndex] = next[toIndex]!;
  next[toIndex] = swap;
  return next.flatMap((line, position) => (line.position === position ? [] : [{ id: line.id, position }]));
}

export type BudgetLineMerchant = {
  merchantKey: string;
  sample: string;
  count: number;
  total: number;
  transactions: FinanceBudgetTxn[];
};

export function budgetMonthCount(txns: readonly { date: string }[]): number {
  const months = new Set<string>();
  for (const txn of txns) {
    if (txn.date.length >= 7) months.add(txn.date.slice(0, 7));
  }
  return Math.max(1, months.size);
}

export function txnsForBudgetLine(txns: readonly FinanceBudgetTxn[], lineId: string): FinanceBudgetTxn[] {
  return txns
    .filter((txn) => !txn.ignored && txn.lineId === lineId)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || Math.abs(b.amount) - Math.abs(a.amount) || a.description.localeCompare(b.description));
}

export function ignoredBudgetTxns(txns: readonly FinanceBudgetTxn[]): FinanceBudgetTxn[] {
  return txns
    .filter((txn) => txn.ignored)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
}

export function merchantsForBudgetLine(
  txns: readonly FinanceBudgetTxn[],
  lineId: string,
  kind: FinanceBudgetLineKind = 'expense',
): BudgetLineMerchant[] {
  return groupBudgetTxns(txnsForBudgetLine(txns, lineId), kind);
}

export function merchantsForIgnoredTxns(txns: readonly FinanceBudgetTxn[]): BudgetLineMerchant[] {
  return groupBudgetTxns(ignoredBudgetTxns(txns), 'expense');
}

export function txnsForMerchant(
  txns: readonly FinanceBudgetTxn[],
  merchantKey: string,
  scope: 'merchant' | 'one',
  txnId?: string,
): FinanceBudgetTxn[] {
  if (scope === 'one') return txns.filter((txn) => txn.id === txnId);
  return txns.filter((txn) => txn.merchantKey === merchantKey);
}

export function lineSpendTotals(
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind'>[],
  txns: readonly FinanceBudgetTxn[],
): Map<string, number> {
  const months = budgetMonthCount(txns);
  const kindById = new Map(lines.map((line) => [line.id, line.kind]));
  const sums = new Map<string, number>();
  for (const txn of txns) {
    if (txn.ignored || !txn.lineId) continue;
    const kind = kindById.get(txn.lineId) ?? 'expense';
    const delta = kind === 'income' ? txn.amount : -txn.amount;
    sums.set(txn.lineId, roundMoney((sums.get(txn.lineId) ?? 0) + delta));
  }
  const out = new Map<string, number>();
  for (const line of lines) {
    out.set(line.id, roundMoney((sums.get(line.id) ?? 0) / months));
  }
  return out;
}

export function isBudgetSet(
  lines: readonly Pick<FinanceBudgetLine, 'planned'>[],
  txns: readonly unknown[],
  setupCompletedAt?: string | null,
): boolean {
  return Boolean(setupCompletedAt) || txns.length > 0 || lines.some((line) => line.planned > 0);
}

export function txnMonthStart(date: string): string {
  return date.length >= 7 ? `${date.slice(0, 7)}-01` : monthStartIso();
}

export function txnsInMonth<T extends { date: string }>(txns: readonly T[], monthStart: string): T[] {
  const prefix = monthStart.slice(0, 7);
  return txns.filter((txn) => txn.date.startsWith(prefix));
}

export function budgetMonthStarts(txns: readonly { date: string }[], now: Date = new Date()): string[] {
  const current = monthStartIso(now);
  const seen = new Set<string>([current]);
  for (const txn of txns) seen.add(txnMonthStart(txn.date));
  const first = [...seen].sort()[0] ?? current;
  const out: string[] = [];
  for (let cursor = first, guard = 0; guard < 240; cursor = shiftMonth(cursor, 1), guard += 1) {
    out.push(cursor);
    if (cursor >= current && !seen.has(shiftMonth(cursor, 1))) break;
  }
  return out;
}

/**
 * Net activity per line for a month.
 * Income: positive inflows increase the total.
 * Expense: outflows increase spend; refunds/returns (positive amounts) reduce it.
 */
export function monthLineSpend(
  txns: readonly FinanceBudgetTxn[],
  monthStart: string,
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind'>[] = [],
): Map<string, number> {
  const kindById = new Map(lines.map((line) => [line.id, line.kind]));
  const sums = new Map<string, number>();
  for (const txn of txnsInMonth(txns, monthStart)) {
    if (txn.ignored || !txn.lineId) continue;
    const kind = kindById.get(txn.lineId);
    const delta =
      kind === 'income' ? txn.amount : kind === 'expense' ? -txn.amount : Math.abs(txn.amount);
    sums.set(txn.lineId, roundMoney((sums.get(txn.lineId) ?? 0) + delta));
  }
  return sums;
}

export function linesForMonth(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  monthStart: string,
  view?: BudgetMonthView,
  appliedCarry?: ReadonlyMap<string, number>,
): FinanceBudgetLine[] {
  const spent = monthLineSpend(txns, monthStart, lines);
  return lines.map((line) => {
    const lineSpent = spent.get(line.id) ?? 0;
    const carry = appliedCarry?.get(line.id) ?? 0;
    // A varying bill (power, water) budgets its real charge once it lands, so the month
    // never shows it over or under; until then the planned amount stands as the estimate.
    const planned = variableBillCharged(line, lineSpent, view) ? lineSpent : plannedForMonth(line, monthStart, view);
    return { ...line, planned: roundMoney(planned + carry), spent: lineSpent };
  });
}

/** A varying bill whose real charge has landed this month (month view, not the spread view). */
export function variableBillCharged(
  line: Pick<FinanceBudgetLine, 'kind' | 'amountVaries' | 'captureSurplus'>,
  spent: number,
  view?: BudgetMonthView,
): boolean {
  return line.kind === 'expense' && Boolean(line.amountVaries) && !line.captureSurplus && !view?.spreadPeriodical && spent > 0;
}

/** A varying bill still waiting for its charge: its budget is only an estimate. */
export function variableBillExpected(
  line: Pick<FinanceBudgetLine, 'kind' | 'amountVaries' | 'captureSurplus' | 'planned' | 'spent'>,
): boolean {
  return line.kind === 'expense' && Boolean(line.amountVaries) && !line.captureSurplus && line.spent <= 0 && line.planned > 0;
}

export type BudgetMonthSummary = {
  monthStart: string;
  label: string;
  incomePlanned: number;
  incomeSpent: number;
  expensePlanned: number;
  expenseSpent: number;
  leftoverPlanned: number;
  leftoverActual: number;
  over: boolean;
  overBy: number;
  left: number;
};

export function monthSummaries(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  now: Date = new Date(),
): BudgetMonthSummary[] {
  return budgetMonthStarts(txns, now).map((monthStart) => {
    const totals = budgetTotals(linesForMonth(lines, txns, monthStart));
    const status = spendStatus(totals.expensePlanned, totals.expenseSpent);
    return {
      monthStart,
      label: monthLabel(monthStart),
      incomePlanned: totals.incomePlanned,
      incomeSpent: totals.incomeSpent,
      expensePlanned: totals.expensePlanned,
      expenseSpent: totals.expenseSpent,
      leftoverPlanned: totals.leftoverPlanned,
      leftoverActual: totals.leftoverActual,
      over: status.over,
      overBy: status.overBy,
      left: status.left,
    };
  });
}

export function defaultTxnDateForMonth(monthStart: string, now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  if (today.startsWith(monthStart.slice(0, 7))) return today;
  return monthStart;
}

function groupBudgetTxns(txns: readonly FinanceBudgetTxn[], kind: FinanceBudgetLineKind): BudgetLineMerchant[] {
  const groups = new Map<string, BudgetLineMerchant>();
  for (const txn of txns) {
    const current = groups.get(txn.merchantKey) ?? {
      merchantKey: txn.merchantKey,
      sample: txn.description,
      count: 0,
      total: 0,
      transactions: [],
    };
    current.count += 1;
    // Expense refunds (positive amounts) reduce the merchant total instead of inflating it.
    current.total = roundMoney(current.total + (kind === 'income' ? txn.amount : -txn.amount));
    current.transactions.push(txn);
    groups.set(txn.merchantKey, current);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.merchantKey.localeCompare(b.merchantKey));
}

/** Display amount under a budget line: spends and income show positive; expense refunds show negative. */
export function budgetTxnDisplayAmount(amount: number, kind: FinanceBudgetLineKind): number {
  return kind === 'income' ? amount : -amount;
}
