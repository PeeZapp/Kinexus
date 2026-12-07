import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  budgetTxnDisplayAmount,
  txnsForBudgetLine,
  type FinanceBudgetLine,
  type FinanceBudgetTxn,
} from '@kinexus/domain';

import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, space } from '@/src/features/shell/theme';

function formatBudgetMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'AUD',
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

function formatTxnDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

export function CategoryTxnsSheet({
  visible,
  line,
  txns,
  currency,
  canEditTxn,
  onClose,
  onReclassifyTxn,
  onDeleteTxn,
}: {
  visible: boolean;
  line: FinanceBudgetLine | null;
  txns: readonly FinanceBudgetTxn[];
  currency: string;
  canEditTxn: (id: string) => boolean;
  onClose: () => void;
  onReclassifyTxn: (txn: FinanceBudgetTxn) => void;
  onDeleteTxn: (id: string) => void;
}) {
  const entries = useMemo(
    () => (line ? txnsForBudgetLine(txns, line.id) : []),
    [line, txns],
  );

  if (!line) return null;

  return (
    <Sheet visible={visible} title={line.name} onClose={onClose}>
      <View style={styles.stack}>
        {entries.length === 0 ? (
          <Text style={styles.empty}>No entries this month.</Text>
        ) : (
          <View style={styles.list}>
            {entries.map((txn) => (
              <View key={txn.id} style={styles.row}>
                <Text style={styles.date}>{formatTxnDate(txn.date)}</Text>
                <Text style={styles.desc} numberOfLines={2}>
                  {txn.description}
                </Text>
                <Text
                  style={[
                    styles.amount,
                    line.kind === 'expense' && txn.amount > 0 ? styles.amountReturn : null,
                  ]}>
                  {formatBudgetMoney(budgetTxnDisplayAmount(txn.amount, line.kind), currency)}
                </Text>
                {canEditTxn(txn.id) ? (
                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => onReclassifyTxn(txn)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Move category">
                      <Text style={styles.move}>Move</Text>
                    </Pressable>
                    <Pressable onPress={() => onDeleteTxn(txn.id)} hitSlop={8}>
                      <Text style={styles.remove}>Remove</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  empty: { color: colors.textMuted, fontSize: 14, paddingVertical: space.lg },
  list: { gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  date: { color: colors.textDim, fontSize: 12, width: 64 },
  desc: { color: colors.text, fontSize: 13, flex: 1, minWidth: 0, lineHeight: 18 },
  amount: { color: colors.text, fontSize: 12, fontWeight: '700', flexShrink: 0 },
  amountReturn: { color: colors.accent },
  actions: { flexDirection: 'row', flexShrink: 0, gap: 10, alignItems: 'center' },
  move: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  remove: { color: colors.danger, fontSize: 12, fontWeight: '700' },
});
