import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { BankFeedAccount } from '@kinexus/domain';

import { colors, radius, space } from '@/src/features/shell/theme';

import {
  activeCats,
  BILL_CADENCE_LABELS,
  BILL_CADENCES,
  billForLine,
  isDayCycle,
  lineMonthly,
  linePath,
  money,
  nextDueAfter,
  nextTwelveMonths,
  PAY_CYCLE_LABELS,
  payerLineName,
  setupTotals,
  type SetupBill,
  type SetupSource,
  type SetupState,
  type WizardLine,
} from './setup-model';
import type { Update } from './SetupBasics';
import { AddButton, Card, Chip, DateStepper, InlineInput, Label, MoneyInput, Seg, Tile, Tiles, Title } from './wizard-ui';

export function SourceScreen({ onPick }: { onPick: (source: SetupSource) => void }) {
  return (
    <>
      <Title>Now let’s fill in the amounts</Title>
      <Pressable onPress={() => onPick('bank')} style={({ pressed }) => [f.hero, pressed && f.pressed]}>
        <Text style={f.badge}>Recommended</Text>
        <View style={f.heroHead}>
          <Text style={f.heroIcon}>🏦</Text>
          <Text style={f.heroTitle}>Connect your bank</Text>
        </View>
        <View style={f.perks}>
          {['Fastest', 'Finds your bills', 'Stays up to date'].map((perk) => (
            <Text key={perk} style={f.perk}>
              ✓ {perk}
            </Text>
          ))}
        </View>
      </Pressable>
      <SmallSource icon="📄" label="Upload a CSV" onPress={() => onPick('csv')} />
      <SmallSource icon="✏️" label="Enter it myself" onPress={() => onPick('manual')} />
    </>
  );
}

function SmallSource({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [f.small, pressed && f.pressed]}>
      <Text style={f.smallIcon}>{icon}</Text>
      <Text style={f.smallLabel}>{label}</Text>
      <Text style={f.chev}>›</Text>
    </Pressable>
  );
}

const HISTORY_OPTIONS = [1, 3, 6, 12] as const;

export function ConnectScreen({
  state,
  update,
  accounts,
  onToggleAccount,
}: {
  state: SetupState;
  update: Update;
  accounts: readonly BankFeedAccount[];
  onToggleAccount: (account: BankFeedAccount) => void;
}) {
  return (
    <>
      <Title>How far back?</Title>
      <Tiles columns={2}>
        {HISTORY_OPTIONS.map((months) => (
          <Tile
            key={months}
            label={months === 1 ? '1 month' : `${months} months`}
            on={state.historyMonths === months}
            onPress={() => update((current) => ({ ...current, historyMonths: months }))}
            radio
          />
        ))}
      </Tiles>
      {accounts.length > 0 ? (
        <>
          <Label>Accounts</Label>
          <Card>
            {accounts.map((account, index) => (
              <Pressable key={account.id} onPress={() => onToggleAccount(account)} style={[f.accRow, index > 0 && f.rowBorder]}>
                <View style={[f.box, account.enabled && f.boxOn]}>{account.enabled ? <Text style={f.tick}>✓</Text> : null}</View>
                <Text style={f.accName} numberOfLines={1}>
                  {account.displayName || account.providerName || 'Account'}
                </Text>
                {account.maskedNumber ? <Text style={f.accNum}>••{account.maskedNumber.slice(-4)}</Text> : null}
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}
    </>
  );
}

export function LoadingScreen({ count, error, onRetry }: { count: number | null; error: string | null; onRetry: () => void }) {
  return (
    <View style={f.center}>
      {error ? (
        <>
          <Text style={f.errorIcon}>!</Text>
          <Text style={f.errorText}>{error}</Text>
          <Pressable onPress={onRetry} style={f.retry}>
            <Text style={f.retryLabel}>Try again</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={colors.accent} />
          {count !== null ? (
            <View style={f.countWrap}>
              <Text style={f.count}>{count}</Text>
              <Text style={f.countLabel}>transactions found</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

export function CsvScreen({ busy, error, onPick }: { busy: boolean; error: string | null; onPick: () => void }) {
  return (
    <>
      <Title>Upload a statement</Title>
      <Pressable onPress={onPick} disabled={busy} style={({ pressed }) => [f.drop, pressed && f.pressed]}>
        {busy ? <ActivityIndicator color={colors.accent} /> : <Text style={f.dropLabel}>📄  Choose CSV file</Text>}
      </Pressable>
      {error ? <Text style={f.inlineError}>{error}</Text> : null}
      <View style={f.banks}>
        {['CommBank', 'Westpac', 'ANZ', 'NAB', '+ most banks'].map((bank) => (
          <Chip key={bank} small label={bank} />
        ))}
      </View>
    </>
  );
}

function billResult(bill: SetupBill, feed: boolean): string {
  if (!bill.directDebit) return 'Reminds you when it’s due';
  if (feed) return bill.varies ? 'Waits for the real charge from your bank' : 'Matched to the bank charge each time';
  return bill.varies ? 'Asks for the amount when it’s due' : 'Added automatically when due';
}

export function BillsScreen({
  state,
  update,
  lines,
  feed,
  onPickLine,
  onRemove,
  onAdd,
}: {
  state: SetupState;
  update: Update;
  lines: readonly WizardLine[];
  feed: boolean;
  onPickLine: (billId: string) => void;
  onRemove: (bill: SetupBill) => void;
  onAdd: () => void;
}) {
  const [cadenceFor, setCadenceFor] = useState<string | null>(null);
  const patch = (id: string, change: Partial<SetupBill>) =>
    update((current) => ({ ...current, bills: current.bills.map((bill) => (bill.id === id ? { ...bill, ...change } : bill)) }));
  const root = (bill: SetupBill) => linePath(lines, bill.lineId).split(' › ')[0] || 'Other';
  return (
    <>
      <Title>Your regular bills</Title>
      {state.bills.map((bill, index) => {
        const group = root(bill);
        const first = index === 0 || root(state.bills[index - 1]!) !== group;
        return (
          <View key={bill.id}>
            {first ? (
              <Label right={<Text style={f.count2}>{state.bills.filter((item) => root(item) === group).length}</Text>}>{group}</Label>
            ) : null}
            <View style={f.bill}>
              <View style={f.billHead}>
                <InlineInput value={bill.name} onChangeText={(name) => patch(bill.id, { name })} placeholder="Bill name" />
                <Pressable hitSlop={8} accessibilityLabel="Remove bill" onPress={() => onRemove(bill)}>
                  <Text style={f.remove}>✕</Text>
                </Pressable>
              </View>
              <View style={f.billMeta}>
                <MoneyInput value={bill.amount} approx={bill.varies} onChangeText={(amount) => patch(bill.id, { amount })} />
                <Pressable
                  style={[f.select, bill.cycleGuess && f.selectAsk]}
                  onPress={() => setCadenceFor(cadenceFor === bill.id ? null : bill.id)}>
                  <Text style={[f.selectLabel, bill.cycleGuess && f.selectAskLabel]}>
                    {bill.cycleGuess ? 'How often?' : BILL_CADENCE_LABELS[bill.cadence]}
                  </Text>
                  <Text style={f.selectChev}>▾</Text>
                </Pressable>
              </View>
              {cadenceFor === bill.id || bill.cycleGuess ? (
                <View style={f.chips}>
                  {BILL_CADENCES.map((cadence) => {
                    const usual = bill.cycleGuess && bill.cycleGuess.source !== 'none' && bill.cadence === cadence;
                    return (
                      <Chip
                        key={cadence}
                        small
                        label={usual ? `✓ ${BILL_CADENCE_LABELS[cadence]} · usual${bill.cycleGuess?.region ? ` in ${bill.cycleGuess.region}` : ''}` : BILL_CADENCE_LABELS[cadence]}
                        on={bill.cadence === cadence && (!bill.cycleGuess || Boolean(usual))}
                        onPress={() => {
                          patch(bill.id, {
                            cadence,
                            cycleGuess: null,
                            ...(bill.lastDate ? { nextDue: nextDueAfter(bill.lastDate, cadence) } : {}),
                          });
                          setCadenceFor(null);
                        }}
                      />
                    );
                  })}
                </View>
              ) : null}
              {bill.cadence !== 'monthly' ? (
                <View style={f.dueRow}>
                  <Text style={f.dueLabel}>Next due</Text>
                  <DateStepper value={bill.nextDue} byMonth={!isDayCycle(bill.cadence)} onChange={(nextDue) => patch(bill.id, { nextDue })} />
                </View>
              ) : null}
              <View style={f.segs}>
                <View style={f.segWrap}>
                  <Seg
                    options={[['dd', 'Direct debit'], ['manual', 'Manual']] as const}
                    value={bill.directDebit ? 'dd' : 'manual'}
                    onChange={(value) => patch(bill.id, { directDebit: value === 'dd' })}
                  />
                </View>
                <View style={f.segWrap}>
                  <Seg
                    options={[['fixed', 'Fixed'], ['varies', 'Varies']] as const}
                    value={bill.varies ? 'varies' : 'fixed'}
                    onChange={(value) => patch(bill.id, { varies: value === 'varies' })}
                  />
                </View>
              </View>
              <View style={f.billFoot}>
                <Text style={f.result}>
                  <Text style={f.dot}>● </Text>
                  {billResult(bill, feed)}
                </Text>
                <Pressable style={f.lineTag} onPress={() => onPickLine(bill.id)}>
                  <Text style={[f.lineTagLabel, !bill.lineId && f.lineTagEmpty]} numberOfLines={1}>
                    {bill.lineId ? linePath(lines, bill.lineId).split(' › ').pop() : 'Category'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        );
      })}
      <AddButton label="Add a bill" onPress={onAdd} />
    </>
  );
}

export function AmountsScreen({
  state,
  update,
  averages,
  currency,
}: {
  state: SetupState;
  update: Update;
  averages: Record<string, number>;
  currency: string;
}) {
  const active = activeCats(state.cats).filter((cat) => !cat.captureSurplus);
  const parents = active.filter((cat) => !cat.parentId);
  const setAmount = (lineId: string, amount: string) =>
    update((current) => ({
      ...current,
      amounts: { ...current.amounts, [lineId]: amount },
      bills: current.bills.map((bill) => (bill.lineId === lineId ? { ...bill, amount } : bill)),
    }));
  const row = (id: string, name: string, child: boolean) => {
    const bill = billForLine(state.bills, id);
    const sub = bill
      ? BILL_CADENCE_LABELS[bill.cadence]
      : averages[id]
        ? `avg ${money(averages[id]!, currency)}`
        : '';
    return (
      <View key={id} style={[f.amtRow, child && f.amtChild]}>
        <View style={f.amtName}>
          <Text style={[f.amtLabel, child && f.amtLabelChild]} numberOfLines={1}>
            {name}
          </Text>
          {sub ? <Text style={f.amtSub}>{sub}</Text> : null}
        </View>
        <MoneyInput value={state.amounts[id] ?? ''} approx={bill?.varies} onChangeText={(amount) => setAmount(id, amount)} />
      </View>
    );
  };
  return (
    <>
      <Title sub="Tap any amount to change it">Monthly amounts</Title>
      <Label>Income · per pay</Label>
      <Card>
        {state.payers.map((payer, index) => (
          <View key={payer.id} style={[f.amtRow, index > 0 && f.rowBorder]}>
            <View style={f.amtName}>
              <Text style={f.amtLabel}>{payerLineName(payer, state.payers)}</Text>
              <Text style={f.amtSub}>{PAY_CYCLE_LABELS[payer.cycle]}</Text>
            </View>
            <MoneyInput
              value={payer.amount}
              onChangeText={(amount) =>
                update((current) => ({
                  ...current,
                  payers: current.payers.map((item) => (item.id === payer.id ? { ...item, amount } : item)),
                }))
              }
            />
          </View>
        ))}
      </Card>
      <Label>Spending</Label>
      <Card>
        {parents.map((parent, index) => {
          const children = active.filter((cat) => cat.parentId === parent.id);
          if (children.length === 0) return <View key={parent.id} style={index > 0 && f.rowBorder}>{row(parent.id, parent.name, false)}</View>;
          const total = children.reduce((sum, child) => sum + lineMonthly(state, child.id), 0);
          return (
            <View key={parent.id} style={index > 0 && f.rowBorder}>
              <View style={f.amtRow}>
                <Text style={[f.amtLabel, f.amtParent]}>{parent.name}</Text>
                <Text style={f.parentTotal}>{money(total, currency)}/mo</Text>
              </View>
              {children.map((child) => row(child.id, child.name, true))}
            </View>
          );
        })}
      </Card>
    </>
  );
}

export function LeftoverScreen({ state, update }: { state: SetupState; update: Update }) {
  return (
    <>
      <Title>Where should leftover money go?</Title>
      <Tiles>
        <Tile
          row
          radio
          icon="🐷"
          label="Savings & investments"
          on={state.leftover === 'savings'}
          onPress={() => update((current) => ({ ...current, leftover: 'savings' }))}
        />
        <Tile
          row
          radio
          icon="🛟"
          label="Keep as a buffer"
          on={state.leftover === 'buffer'}
          onPress={() => update((current) => ({ ...current, leftover: 'buffer' }))}
        />
      </Tiles>
    </>
  );
}

export function SummaryScreen({ state, currency }: { state: SetupState; currency: string }) {
  const totals = setupTotals(state);
  const bars = nextTwelveMonths(state);
  const max = Math.max(1, ...bars.map((bar) => bar.spending));
  const left = totals.income - totals.spending;
  const categories = activeCats(state.cats).filter((cat) => !cat.parentId && !cat.captureSurplus).length;
  return (
    <>
      <Title>Your budget</Title>
      <View style={f.stats}>
        <Stat label="Income / mo" value={money(totals.income, currency)} />
        <Stat label="Spending / mo" value={money(totals.spending, currency)} />
        <Stat
          wide
          warn={left < 0}
          label={`Left over → ${state.leftover === 'buffer' ? 'Buffer' : 'Savings'}`}
          value={money(left, currency)}
        />
      </View>
      <Label>Next 12 months</Label>
      <View style={f.months}>
        {bars.map((bar) => (
          <View key={bar.monthStart} style={f.month}>
            <View style={f.barTrack}>
              <View style={[f.bar, bar.high && f.barHigh, { height: `${Math.max(4, Math.round((bar.spending / max) * 100))}%` }]} />
            </View>
            <Text style={f.monthLabel}>{bar.label}</Text>
          </View>
        ))}
      </View>
      <View style={f.legend}>
        <View style={[f.legendDot, f.barHigh]} />
        <Text style={f.legendLabel}>Bigger bill months</Text>
      </View>
      <Text style={f.counts}>
        {categories} categories · {state.bills.length} bills · {state.bills.filter((bill) => bill.directDebit).length} direct debits
      </Text>
    </>
  );
}

function Stat({ label, value, wide, warn }: { label: string; value: string; wide?: boolean; warn?: boolean }) {
  return (
    <View style={[f.stat, wide && f.statWide]}>
      <Text style={f.statLabel}>{label}</Text>
      <Text style={[f.statValue, warn && f.statWarn]}>{value}</Text>
    </View>
  );
}

export function FinishedScreen() {
  return (
    <View style={f.center}>
      <Text style={f.bigTick}>✓</Text>
      <Text style={f.doneTitle}>You’re all set</Text>
    </View>
  );
}

const f = StyleSheet.create({
  pressed: { opacity: 0.75 },
  hero: {
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    padding: space.lg,
    gap: space.md,
    marginBottom: space.md,
  },
  badge: {
    alignSelf: 'flex-start',
    color: colors.bg,
    backgroundColor: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heroIcon: { fontSize: 28 },
  heroTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  perks: { gap: 4 },
  perk: { color: colors.text, fontSize: 14 },
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    marginBottom: space.sm,
  },
  smallIcon: { fontSize: 20 },
  smallLabel: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  chev: { color: colors.textMuted, fontSize: 20 },
  accRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: colors.bg, fontSize: 13, fontWeight: '900' },
  accName: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  accNum: { color: colors.textDim, fontSize: 13 },
  center: { alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: space.lg },
  countWrap: { alignItems: 'center' },
  count: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  countLabel: { color: colors.textMuted },
  errorIcon: {
    color: colors.danger,
    fontSize: 28,
    fontWeight: '900',
    width: 56,
    height: 56,
    lineHeight: 56,
    textAlign: 'center',
    borderRadius: 28,
    backgroundColor: colors.dangerBg,
    overflow: 'hidden',
  },
  errorText: { color: colors.text, fontSize: 15, textAlign: 'center', paddingHorizontal: space.lg },
  retry: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  retryLabel: { color: colors.accent, fontWeight: '700' },
  drop: {
    height: 140,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropLabel: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  inlineError: { color: colors.danger, marginTop: space.sm, textAlign: 'center' },
  banks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, justifyContent: 'center', marginTop: space.md },
  count2: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  bill: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    padding: space.md,
    gap: space.sm,
    marginBottom: space.sm,
  },
  billHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  remove: { color: colors.textDim, fontSize: 16, paddingHorizontal: 4 },
  billMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  select: {
    flex: 1,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
  selectLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
  selectChev: { color: colors.textMuted, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  selectAsk: { borderColor: colors.warning },
  selectAskLabel: { color: colors.warning },
  dueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dueLabel: { color: colors.textMuted, fontSize: 14 },
  segs: { flexDirection: 'row', gap: space.sm },
  segWrap: { flex: 1 },
  billFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  result: { color: colors.textMuted, fontSize: 13, flex: 1 },
  dot: { color: colors.accent, fontSize: 10 },
  lineTag: { maxWidth: '45%', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.bgHover },
  lineTagLabel: { color: colors.text, fontSize: 12, fontWeight: '600' },
  lineTagEmpty: { color: colors.warning },
  amtRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10 },
  amtChild: { paddingLeft: space.xl },
  amtName: { flex: 1, minWidth: 0 },
  amtLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  amtLabelChild: { fontWeight: '400' },
  amtParent: { flex: 1 },
  amtSub: { color: colors.textDim, fontSize: 12, marginTop: 1 },
  parentTotal: { color: colors.textMuted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  statWide: { flexBasis: '100%', backgroundColor: colors.accentSoft, borderColor: colors.accentMuted },
  statLabel: { color: colors.textMuted, fontSize: 13 },
  statValue: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statWarn: { color: colors.danger },
  months: { flexDirection: 'row', gap: 4, height: 120, alignItems: 'flex-end' },
  month: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 4, backgroundColor: colors.accentMuted },
  barHigh: { backgroundColor: colors.warning },
  monthLabel: { color: colors.textDim, fontSize: 11 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendLabel: { color: colors.textMuted, fontSize: 12 },
  counts: { color: colors.textMuted, fontSize: 13, marginTop: space.lg },
  bigTick: {
    color: colors.bg,
    backgroundColor: colors.accent,
    width: 80,
    height: 80,
    borderRadius: 40,
    textAlign: 'center',
    lineHeight: 80,
    fontSize: 40,
    fontWeight: '900',
    overflow: 'hidden',
  },
  doneTitle: { color: colors.text, fontSize: 26, fontWeight: '700' },
});
