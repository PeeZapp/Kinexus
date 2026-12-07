import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FinanceBudgetLine, FinanceBudgetTxn } from '@kinexus/domain';

import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, radius, space } from '@/src/features/shell/theme';
import {
  BUDGET_REPORT_PERIODS,
  buildBudgetReport,
  budgetReportPeriodLabel,
  type BudgetReportCategory,
  type BudgetReportPeriod,
} from '@/src/features/finances/budget/budget-report';

/** Whole dollars only — keeps report figures short on narrow screens. */
function money(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return '—';
  const rounded = Math.round(amount);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'AUD',
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    }).format(rounded);
  } catch {
    return String(rounded);
  }
}

export function BudgetReportSheet({
  visible,
  lines,
  txns,
  endMonth,
  currency,
  onClose,
}: {
  visible: boolean;
  lines: readonly FinanceBudgetLine[];
  txns: readonly FinanceBudgetTxn[];
  endMonth: string;
  currency: string;
  onClose: () => void;
}) {
  const [period, setPeriod] = useState<BudgetReportPeriod>(6);
  const report = useMemo(
    () => (visible ? buildBudgetReport(lines, txns, endMonth, period) : null),
    [endMonth, lines, period, txns, visible],
  );

  return (
    <Sheet visible={visible} title="Budget report" onClose={onClose} wide desktopMaxWidth={720}>
      <View style={styles.stack}>
        <View style={styles.periodGrid}>
          {BUDGET_REPORT_PERIODS.map((item) => {
            const on = period === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setPeriod(item)}
                style={({ pressed }) => [
                  styles.periodTile,
                  on && styles.periodTileOn,
                  pressed && styles.periodTilePressed,
                ]}>
                <Text style={[styles.periodTileLabel, on && styles.periodTileLabelOn]}>
                  {budgetReportPeriodLabel(item)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {report ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroRange}>{report.rangeLabel}</Text>
              <HeroStat label="Income" value={money(report.incomeReceived, currency)} />
              <HeroStat label="Spent" value={money(report.expenseSpent, currency)} />
              <HeroStat
                label={report.leftoverActual >= 0 ? 'Left' : 'Short'}
                value={money(Math.abs(report.leftoverActual), currency)}
                tone={report.leftoverActual >= 0 ? 'good' : 'danger'}
                last
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Plan vs actual</Text>
              <View style={styles.pairGrid}>
                <PairRow
                  label="Income planned"
                  value={money(report.incomePlanned, currency)}
                  aside={money(report.incomeReceived, currency)}
                  asideLabel="Received"
                />
                <PairRow
                  label="Expense budget"
                  value={money(report.expensePlanned, currency)}
                  aside={money(report.expenseSpent, currency)}
                  asideLabel="Spent"
                  asideTone={report.expenseSpent > report.expensePlanned ? 'danger' : undefined}
                />
                <PairRow
                  label="Monthly average"
                  value={money(report.avgExpensePlanned, currency)}
                  aside={money(report.avgExpenseSpent, currency)}
                  asideLabel="Spent"
                />
                <PairRow
                  label="Months on track"
                  value={`${report.monthsOnTrack} / ${report.months.length}`}
                  aside={report.monthsOver > 0 ? `${report.monthsOver} over` : 'All clear'}
                  asideTone={report.monthsOver > 0 ? 'danger' : 'good'}
                  last
                />
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>By month</Text>
              <View style={styles.table}>
                <View style={[styles.tableRow, styles.tableHead]}>
                  <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colMonth]}>Month</Text>
                  <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colNum]}>Budget</Text>
                  <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colNum]}>Spent</Text>
                  <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colNum]}>Result</Text>
                </View>
                {report.months.map((item) => (
                  <View key={item.monthStart} style={styles.tableRow}>
                    <Text style={[styles.tableCell, styles.colMonth]}>{item.shortLabel}</Text>
                    <Text style={[styles.tableCell, styles.colNum]}>{money(item.expensePlanned, currency)}</Text>
                    <Text style={[styles.tableCell, styles.colNum, item.over && styles.danger]}>
                      {money(item.expenseSpent, currency)}
                    </Text>
                    <Text
                      style={[
                        styles.tableCell,
                        styles.colNum,
                        item.leftover >= 0 ? styles.good : styles.danger,
                      ]}>
                      {money(item.leftover, currency)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {report.expenses.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Expenses</Text>
                <CategoryTable rows={report.expenses} currency={currency} actualLabel="Spent" />
              </View>
            ) : null}

            {report.income.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Income</Text>
                <CategoryTable rows={report.income} currency={currency} actualLabel="Received" />
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </Sheet>
  );
}

function HeroStat({
  label,
  value,
  tone,
  last,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'danger';
  last?: boolean;
}) {
  return (
    <View style={[styles.heroStat, last && styles.heroStatLast]}>
      <Text style={styles.heroStatLabel}>{label}</Text>
      <Text
        style={[
          styles.heroStatValue,
          tone === 'good' && styles.good,
          tone === 'danger' && styles.danger,
        ]}
        numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function PairRow({
  label,
  value,
  aside,
  asideLabel,
  asideTone,
  last,
}: {
  label: string;
  value: string;
  aside: string;
  asideLabel: string;
  asideTone?: 'good' | 'danger';
  last?: boolean;
}) {
  return (
    <View style={[styles.pairRow, last && styles.pairRowLast]}>
      <View style={styles.pairCopy}>
        <Text style={styles.pairLabel}>{label}</Text>
        <Text style={styles.pairValue}>{value}</Text>
      </View>
      <View style={styles.pairAside}>
        <Text style={styles.pairAsideLabel}>{asideLabel}</Text>
        <Text
          style={[
            styles.pairAsideValue,
            asideTone === 'good' && styles.good,
            asideTone === 'danger' && styles.danger,
          ]}>
          {aside}
        </Text>
      </View>
    </View>
  );
}

function CategoryTable({
  rows,
  currency,
  actualLabel,
}: {
  rows: BudgetReportCategory[];
  currency: string;
  actualLabel: string;
}) {
  return (
    <View style={styles.table}>
      <View style={[styles.tableRow, styles.tableHead]}>
        <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colName]}>Category</Text>
        <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colNum]}>Budget</Text>
        <Text style={[styles.tableCell, styles.tableHeadLabel, styles.colNum]}>{actualLabel}</Text>
      </View>
      {rows.map((row) => (
        <View key={row.id} style={styles.tableRow}>
          <Text style={[styles.tableCell, styles.colName]} numberOfLines={1}>
            {row.name}
          </Text>
          <Text style={[styles.tableCell, styles.colNum]}>{money(row.planned, currency)}</Text>
          <Text style={[styles.tableCell, styles.colNum, row.kind === 'expense' && row.over && styles.danger]}>
            {money(row.actual, currency)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.lg, paddingBottom: space.xl },
  periodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  periodTile: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  periodTileOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  periodTilePressed: { opacity: 0.85 },
  periodTileLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  periodTileLabelOn: { color: colors.accent },
  hero: {
    gap: 0,
    paddingTop: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  heroRange: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  heroStat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  heroStatLast: { borderBottomWidth: 0 },
  heroStatLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  heroStatValue: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  section: { gap: space.sm },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  pairGrid: {
    gap: 0,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
  },
  pairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pairCopy: { flex: 1, minWidth: 0, gap: 2 },
  pairLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  pairValue: { color: colors.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pairAside: { alignItems: 'flex-end', gap: 2 },
  pairAsideLabel: { color: colors.textDim, fontSize: 11, fontWeight: '700' },
  pairAsideValue: { color: colors.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pairRowLast: { borderBottomWidth: 0 },
  table: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
  },
  tableHead: { backgroundColor: colors.bgHover },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tableCell: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  tableHeadLabel: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  colMonth: { width: 72 },
  colName: { flex: 1, minWidth: 0 },
  colNum: { width: 72, textAlign: 'right' },
  good: { color: colors.accent },
  danger: { color: colors.danger },
});
