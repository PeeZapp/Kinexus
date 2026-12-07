import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  budgetTxnDisplayAmount,
  formatMoney,
  looksLikeExpenseReturn,
  type FinanceBudgetLine,
  type FinanceBudgetLineKind,
  type FinanceBudgetTxn,
  type StatementAssignment,
} from '@kinexus/domain';

import { Btn, Field, Pill } from '@/src/features/household/ui';
import { BudgetCategoryTreePicker } from '@/src/features/finances/budget/BudgetCategoryTreePicker';
import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, radius, space } from '@/src/features/shell/theme';

export function BudgetReclassifySheet({
  visible,
  txns,
  merchantIds,
  lines,
  currency,
  busy,
  error,
  onClose,
  onSave,
}: {
  visible: boolean;
  txns: readonly FinanceBudgetTxn[];
  merchantIds?: readonly string[];
  lines: readonly FinanceBudgetLine[];
  currency: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (assignment: StatementAssignment, txnIds: readonly string[]) => Promise<void>;
}) {
  const [customName, setCustomName] = useState('');
  const [scope, setScope] = useState<'selected' | 'merchant'>('selected');
  const sample = txns[0] ?? null;
  const mixed = txns.some((txn) => txn.amount >= 0) && txns.some((txn) => txn.amount < 0);
  const allPositive = txns.every((txn) => txn.amount >= 0);
  const looksLikeReturn =
    allPositive && txns.some((txn) => looksLikeExpenseReturn(`${txn.merchantKey} ${txn.description}`, txn.amount));
  // Positive amounts may be income or an expense refund — offer both when unclear.
  const kind: FinanceBudgetLineKind = allPositive && !looksLikeReturn ? 'income' : 'expense';
  const offerBoth = mixed || (allPositive && !looksLikeReturn);
  const kinds = useMemo(
    () => (offerBoth ? (['expense', 'income'] as const) : ([kind] as const)),
    [kind, offerBoth],
  );
  const fallback = kind === 'income' ? 'Sundry income' : 'Other';
  const total = useMemo(
    () => txns.reduce((sum, txn) => sum + budgetTxnDisplayAmount(txn.amount, kind), 0),
    [kind, txns],
  );
  const sameMerchant = Boolean(sample && txns.every((txn) => txn.merchantKey === sample.merchantKey));
  const extraMerchant = (merchantIds?.length ?? 0) > txns.length && sameMerchant && txns.length === 1;
  const selectedId = sample?.lineId ?? null;

  useEffect(() => {
    if (!visible) return;
    setCustomName('');
    setScope('selected');
  }, [sample?.id, txns.length, visible]);

  if (!sample) return null;

  function apply(assignment: StatementAssignment) {
    const ids = scope === 'merchant' && merchantIds && merchantIds.length > 0 ? merchantIds : txns.map((txn) => txn.id);
    void onSave(assignment, ids);
  }

  return (
    <Sheet visible={visible} title={txns.length > 1 ? `Reclassify ${txns.length}` : 'Reclassify'} onClose={onClose}>
      <View style={styles.stack}>
        <View style={styles.card}>
          {txns.length === 1 ? (
            <>
              <Text style={styles.merchant}>{sample.merchantKey}</Text>
              <Text style={styles.sample}>{sample.description}</Text>
              <Text style={styles.meta}>
                {formatTxnDate(sample.date)} · {formatMoney(budgetTxnDisplayAmount(sample.amount, kind), currency)}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.merchant}>{txns.length} transactions</Text>
              <Text style={styles.sample}>
                {sameMerchant ? sample.merchantKey : `${new Set(txns.map((txn) => txn.merchantKey)).size} merchants`}
              </Text>
              <Text style={styles.meta}>{formatMoney(total, currency)} total</Text>
              {txns.slice(0, 4).map((txn) => (
                <Text key={txn.id} style={styles.meta} numberOfLines={1}>
                  {formatTxnDate(txn.date)} · {txn.description}
                </Text>
              ))}
              {txns.length > 4 ? <Text style={styles.meta}>+{txns.length - 4} more</Text> : null}
            </>
          )}
        </View>
        {extraMerchant ? (
          <View style={styles.wrap}>
            <Pill label="This transaction" active={scope === 'selected'} onPress={() => setScope('selected')} />
            <Pill
              label={`All ${merchantIds?.length ?? 0} from ${sample.merchantKey}`}
              active={scope === 'merchant'}
              onPress={() => setScope('merchant')}
            />
          </View>
        ) : null}
        <Text style={styles.label}>
          {offerBoth
            ? 'Move to'
            : kind === 'income'
              ? 'Which income is this?'
              : looksLikeReturn
                ? 'Which expense does this refund?'
                : 'Which expense is this?'}
        </Text>
        <BudgetCategoryTreePicker
          lines={lines}
          kinds={kinds}
          selectedId={selectedId}
          showIgnore={false}
          onPick={(assignment) => apply(assignment)}
        />
        <Field
          label="Or a new category"
          value={customName}
          onChangeText={setCustomName}
          placeholder="Coffee, sport, pets…"
          autoCapitalize="words"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.wrap}>
          <Btn
            label="Use this name"
            variant="secondary"
            onPress={() => apply({ kind, name: customName.trim() })}
            disabled={!customName.trim() || busy}
            busy={busy}
          />
          <Btn label={`Skip as ${fallback}`} variant="ghost" onPress={() => apply({ kind, name: fallback })} disabled={busy} />
          <Btn label="Ignore / transfer" variant="ghost" onPress={() => apply({ ignore: true })} disabled={busy} />
        </View>
        <Pressable onPress={onClose} disabled={busy}>
          <Text style={styles.meta}>Cancel</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

export function formatTxnDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  stack: { gap: 12, paddingBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  error: { color: colors.danger, fontSize: 13 },
  card: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 6,
  },
  merchant: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sample: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  meta: { color: colors.textDim, fontSize: 12 },
});
