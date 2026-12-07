import {
  budgetLineGroups,
  budgetTotals,
  effectiveIncome,
  isSurplusCaptureLine,
  linesForMonth,
  monthLabel,
  rollupLine,
  shiftMonth,
  spendStatus,
  type FinanceBudgetLine,
  type FinanceBudgetTxn,
} from '@kinexus/domain';

export const BUDGET_REPORT_PERIODS = [3, 6, 12, 24] as const;
export type BudgetReportPeriod = (typeof BUDGET_REPORT_PERIODS)[number];

export type BudgetReportMonth = {
  monthStart: string;
  label: string;
  shortLabel: string;
  incomePlanned: number;
  incomeReceived: number;
  expensePlanned: number;
  expenseSpent: number;
  leftover: number;
  over: boolean;
  overBy: number;
};

export type BudgetReportCategory = {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  planned: number;
  actual: number;
  over: boolean;
  overBy: number;
  left: number;
};

export type BudgetReport = {
  period: BudgetReportPeriod;
  periodLabel: string;
  endMonth: string;
  startMonth: string;
  rangeLabel: string;
  months: BudgetReportMonth[];
  incomePlanned: number;
  incomeReceived: number;
  expensePlanned: number;
  expenseSpent: number;
  leftoverPlanned: number;
  leftoverActual: number;
  monthsOver: number;
  monthsOnTrack: number;
  avgExpenseSpent: number;
  avgExpensePlanned: number;
  income: BudgetReportCategory[];
  expenses: BudgetReportCategory[];
};

export function budgetReportPeriodLabel(period: BudgetReportPeriod): string {
  return period === 24 ? '2 years' : `${period} months`;
}

function shortMonth(monthStart: string): string {
  const match = /^(\d{4})-(\d{2})-01$/.exec(monthStart);
  if (!match) return monthStart;
  return new Date(Number(match[1]), Number(match[2]) - 1, 1).toLocaleString(undefined, {
    month: 'short',
    year: '2-digit',
  });
}

function rangeLabel(startMonth: string, endMonth: string): string {
  const start = /^(\d{4})-(\d{2})-01$/.exec(startMonth);
  const end = /^(\d{4})-(\d{2})-01$/.exec(endMonth);
  if (!start || !end) return `${monthLabel(startMonth)} – ${monthLabel(endMonth)}`;
  const startDate = new Date(Number(start[1]), Number(start[2]) - 1, 1);
  const endDate = new Date(Number(end[1]), Number(end[2]) - 1, 1);
  const sameYear = start[1] === end[1];
  const startText = startDate.toLocaleString(undefined, {
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
  const endText = endDate.toLocaleString(undefined, { month: 'short', year: 'numeric' });
  return `${startText} – ${endText}`;
}

export function buildBudgetReport(
  lines: readonly FinanceBudgetLine[],
  txns: readonly FinanceBudgetTxn[],
  endMonth: string,
  period: BudgetReportPeriod,
): BudgetReport {
  const startMonth = shiftMonth(endMonth, -(period - 1));
  const monthStarts: string[] = [];
  for (let i = 0; i < period; i += 1) monthStarts.push(shiftMonth(startMonth, i));

  const categoryTotals = new Map<
    string,
    { name: string; kind: 'income' | 'expense'; planned: number; actual: number }
  >();

  const months: BudgetReportMonth[] = monthStarts.map((monthStart) => {
    const monthLines = linesForMonth(lines, txns, monthStart);
    const totals = budgetTotals(monthLines);
    const incomeReceived = effectiveIncome(totals);
    const status = spendStatus(totals.expensePlanned, totals.expenseSpent);
    for (const group of budgetLineGroups(monthLines)) {
      if (isSurplusCaptureLine(group.parent)) continue;
      const rolled = rollupLine(group.parent, monthLines);
      const current = categoryTotals.get(group.parent.id) ?? {
        name: group.parent.name,
        kind: group.parent.kind,
        planned: 0,
        actual: 0,
      };
      current.planned += Math.max(0, rolled.planned);
      current.actual += Math.max(0, rolled.spent);
      categoryTotals.set(group.parent.id, current);
    }
    return {
      monthStart,
      label: monthLabel(monthStart),
      shortLabel: shortMonth(monthStart),
      incomePlanned: totals.incomePlanned,
      incomeReceived,
      expensePlanned: totals.expensePlanned,
      expenseSpent: totals.expenseSpent,
      leftover: incomeReceived - totals.expenseSpent,
      over: status.over,
      overBy: status.overBy,
    };
  });

  const incomePlanned = months.reduce((sum, item) => sum + item.incomePlanned, 0);
  const incomeReceived = months.reduce((sum, item) => sum + item.incomeReceived, 0);
  const expensePlanned = months.reduce((sum, item) => sum + item.expensePlanned, 0);
  const expenseSpent = months.reduce((sum, item) => sum + item.expenseSpent, 0);
  const monthsOver = months.filter((item) => item.over).length;

  const categories = [...categoryTotals.entries()].map(([id, item]) => {
    const status = spendStatus(item.planned, item.actual);
    return {
      id,
      name: item.name,
      kind: item.kind,
      planned: round2(item.planned),
      actual: round2(item.actual),
      over: status.over,
      overBy: status.overBy,
      left: status.left,
    };
  });

  const sortCats = (a: BudgetReportCategory, b: BudgetReportCategory) =>
    b.actual - a.actual || a.name.localeCompare(b.name);

  return {
    period,
    periodLabel: budgetReportPeriodLabel(period),
    endMonth,
    startMonth,
    rangeLabel: rangeLabel(startMonth, endMonth),
    months,
    incomePlanned: round2(incomePlanned),
    incomeReceived: round2(incomeReceived),
    expensePlanned: round2(expensePlanned),
    expenseSpent: round2(expenseSpent),
    leftoverPlanned: round2(incomePlanned - expensePlanned),
    leftoverActual: round2(incomeReceived - expenseSpent),
    monthsOver,
    monthsOnTrack: months.length - monthsOver,
    avgExpenseSpent: round2(expenseSpent / period),
    avgExpensePlanned: round2(expensePlanned / period),
    income: categories.filter((item) => item.kind === 'income').sort(sortCats),
    expenses: categories.filter((item) => item.kind === 'expense').sort(sortCats),
  };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
