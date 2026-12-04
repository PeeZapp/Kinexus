import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ShopSort } from '@kinexus/domain';

import { colors, radius, space } from '@/src/features/shell/theme';

import { BILL_CADENCE_LABELS, IGNORE, linePath, money, shopName, type SortView, type WizardLine } from './setup-model';
import { Label } from './wizard-ui';

const LOGO_COLORS = ['#2F6F5E', '#6B4FA0', '#A0522D', '#2B5F8A', '#8A2B4F', '#5F6B2B', '#2B7A8A', '#8A6A2B'];

export function logoColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return LOGO_COLORS[hash % LOGO_COLORS.length]!;
}

export type PickRequest = { shopId: string } | { txnId: string; shopId: string };

const QUEUE_PAGE = 25;

export function SortScreen({
  view,
  lines,
  percent,
  txnAssign,
  currency,
  onAssign,
  onPick,
  onAddStatement,
  statementBusy,
  statementNote,
}: {
  view: SortView;
  lines: readonly WizardLine[];
  percent: number;
  txnAssign: Record<string, string>;
  currency: string;
  onAssign: (shopId: string, target: string) => void;
  onPick: (request: PickRequest) => void;
  /** Bank setup: add an old (closed or replaced) account's statement to learn from. */
  onAddStatement?: () => void;
  statementBusy?: boolean;
  /** Added statement summary or error. */
  statementNote?: string | null;
}) {
  const [autoOpen, setAutoOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [shown, setShown] = useState(QUEUE_PAGE);
  const fmt = (n: number, cents = false) => money(n, currency, cents);

  const auto = view.sorts.filter((sort) => sort.status === 'auto' && view.target.get(sort.shop.id) !== null);
  const autoIds = new Set(auto.map((sort) => sort.shop.id));
  const queue = view.sorts
    .filter((sort) => !view.target.get(sort.shop.id))
    .sort((a, b) => b.shop.total - a.shop.total);
  const done = view.sorts.filter((sort) => view.target.get(sort.shop.id) && !autoIds.has(sort.shop.id));
  const sortedCount = view.sorts.length - queue.length;

  const tag = (sort: ShopSort) => {
    const target = view.target.get(sort.shop.id);
    return (
      <Pressable style={st.tag} onPress={() => onPick({ shopId: sort.shop.id })}>
        <Text style={[st.tagLabel, target === IGNORE && st.tagIgnored]} numberOfLines={1}>
          {target === IGNORE ? 'Ignored' : linePath(lines, target)}
        </Text>
      </Pressable>
    );
  };

  const card = (sort: ShopSort) => {
    const { shop } = sort;
    const open = expanded === shop.id;
    const suggestion = sort.lineId ? linePath(lines, sort.lineId) : '';
    const refund = shop.direction === 'in' && lines.find((line) => line.id === sort.lineId)?.kind === 'expense';
    const bill = sort.recurring && (sort.recurring.repeatCycle || sort.recurring.cadence);
    const cadence = sort.recurring ? sort.recurring.repeatCycle ?? sort.recurring.cadence : null;
    return (
      <View key={shop.id} style={st.shop}>
        <View style={st.shopHead}>
          <View style={[st.logo, { backgroundColor: logoColor(shop.merchantKey) }]}>
            <Text style={st.logoLabel}>{shopName(shop).charAt(0)}</Text>
          </View>
          <View style={st.shopName}>
            <Text style={st.shopTitle} numberOfLines={1}>
              {shopName(shop)}
            </Text>
            <Pressable onPress={() => setExpanded(open ? null : shop.id)} hitSlop={4}>
              <Text style={st.shopCount}>
                {shop.count} transaction{shop.count === 1 ? '' : 's'} {open ? '▾' : '›'}
              </Text>
            </Pressable>
          </View>
          <Text style={[st.shopAmount, shop.direction === 'in' && st.incoming]}>
            {shop.direction === 'in' ? '+' : ''}
            {fmt(shop.total)}
          </Text>
        </View>
        {sort.status === 'transfer' ? (
          <Text style={[st.why, st.whyMuted]}>⇄ Looks like a transfer</Text>
        ) : bill && sort.recurring && cadence ? (
          <Text style={st.why}>
            ↻ {BILL_CADENCE_LABELS[cadence as keyof typeof BILL_CADENCE_LABELS] ?? cadence} · {sort.recurring.varies ? '≈ ' : ''}
            {fmt(sort.recurring.amount, true)}
          </Text>
        ) : null}
        {open ? (
          <View style={st.txns}>
            {shop.txns.map((txn) => {
              const own = txnAssign[txn.id];
              return (
                <View key={txn.id} style={st.txn}>
                  <Text style={st.txnDate}>{txn.date.slice(8, 10)}/{txn.date.slice(5, 7)}</Text>
                  <Text style={st.txnAmount}>{fmt(Math.abs(txn.amount), true)}</Text>
                  <Pressable style={[st.tag, !own && st.tagQuiet]} onPress={() => onPick({ txnId: txn.id, shopId: shop.id })}>
                    <Text style={[st.tagLabel, !own && st.tagQuietLabel]} numberOfLines={1}>
                      {own ? (own === IGNORE ? 'Ignored' : linePath(lines, own).split(' › ').pop()) : 'Same as shop'}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
        <View style={st.actions}>
          {sort.status === 'transfer' ? (
            <>
              <ActionBtn primary label="Ignore" onPress={() => onAssign(shop.id, IGNORE)} />
              <ActionBtn label="Categorise" onPress={() => onPick({ shopId: shop.id })} />
            </>
          ) : sort.lineId && suggestion ? (
            <>
              <ActionBtn primary label={`✓ ${bill ? 'Bill · ' : refund ? 'Refund · ' : ''}${suggestion}`} onPress={() => onAssign(shop.id, sort.lineId!)} />
              <ActionBtn label="Change" onPress={() => onPick({ shopId: shop.id })} />
            </>
          ) : (
            <>
              <ActionBtn primary label="Choose category" onPress={() => onPick({ shopId: shop.id })} />
              <ActionBtn label="Ignore" onPress={() => onAssign(shop.id, IGNORE)} />
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <>
      <View style={st.head}>
        <Text style={st.pct}>{percent}%</Text>
        <Text style={st.of}>
          {sortedCount} of {view.sorts.length} shops sorted
        </Text>
      </View>
      <View style={st.meter}>
        <View style={[st.meterFill, { width: `${percent}%` }]} />
      </View>
      {onAddStatement ? (
        <Pressable style={st.more} onPress={onAddStatement} disabled={statementBusy}>
          <Text style={st.moreLabel}>{statementBusy ? 'Reading…' : '＋ Old account statement'}</Text>
          {statementNote ? <Text style={st.of}>{statementNote}</Text> : null}
        </Pressable>
      ) : null}
      {auto.length > 0 ? (
        <Pressable style={st.auto} onPress={() => setAutoOpen(!autoOpen)}>
          <Text style={st.autoIcon}>✓</Text>
          <Text style={st.autoLabel}>{auto.length} sorted automatically</Text>
          <Text style={st.autoAmount}>{fmt(auto.reduce((sum, sort) => sum + sort.shop.total, 0))}</Text>
          <Text style={st.chev}>{autoOpen ? '▾' : '›'}</Text>
        </Pressable>
      ) : null}
      {autoOpen ? (
        <View style={st.list}>
          {auto.map((sort) => (
            <View key={sort.shop.id} style={st.listRow}>
              <Text style={st.listName} numberOfLines={1}>
                {shopName(sort.shop)}
              </Text>
              {tag(sort)}
            </View>
          ))}
        </View>
      ) : null}
      {queue.length > 0 ? (
        <View style={st.queue}>
          {queue.slice(0, shown).map(card)}
          {queue.length > shown ? (
            <Pressable style={st.more} onPress={() => setShown(shown + QUEUE_PAGE)}>
              <Text style={st.moreLabel}>Show {Math.min(QUEUE_PAGE, queue.length - shown)} more</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={st.allDone}>
          <Text style={st.bigTick}>✓</Text>
          <Text style={st.allDoneLabel}>All sorted</Text>
        </View>
      )}
      {done.length > 0 ? (
        <>
          <Label>Done</Label>
          <View style={st.list}>
            {done.map((sort) => (
              <View key={sort.shop.id} style={st.listRow}>
                <Text style={st.listName} numberOfLines={1}>
                  {shopName(sort.shop)}
                </Text>
                {tag(sort)}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}

function ActionBtn({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.action, primary && st.actionPrimary, pressed && st.pressed]}>
      <Text style={[st.actionLabel, primary && st.actionLabelPrimary]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  pressed: { opacity: 0.75 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  pct: { color: colors.text, fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] },
  of: { color: colors.textMuted, fontSize: 14 },
  meter: { height: 6, borderRadius: 3, backgroundColor: colors.bgHover, marginTop: space.sm, overflow: 'hidden' },
  meterFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
  auto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  autoIcon: { color: colors.accent, fontSize: 16, fontWeight: '900' },
  autoLabel: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  autoAmount: { color: colors.textMuted, fontSize: 14, fontVariant: ['tabular-nums'] },
  chev: { color: colors.textMuted, fontSize: 16, width: 14, textAlign: 'right' },
  list: { marginTop: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCard },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: -1,
  },
  listName: { color: colors.text, fontSize: 14, flex: 1 },
  tag: {
    maxWidth: '58%',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.bgHover,
  },
  tagLabel: { color: colors.text, fontSize: 12, fontWeight: '600' },
  tagIgnored: { color: colors.textDim },
  tagQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  tagQuietLabel: { color: colors.textDim },
  queue: { gap: space.sm, marginTop: space.md },
  shop: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCard, padding: space.md, gap: space.sm },
  shopHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  logo: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  logoLabel: { color: '#fff', fontSize: 17, fontWeight: '800' },
  shopName: { flex: 1, minWidth: 0 },
  shopTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  shopCount: { color: colors.textMuted, fontSize: 13, marginTop: 1 },
  shopAmount: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  incoming: { color: colors.accent },
  why: { color: colors.warning, fontSize: 13, fontWeight: '600' },
  whyMuted: { color: colors.textMuted },
  txns: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.xs },
  txn: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 5 },
  txnDate: { color: colors.textMuted, fontSize: 13, width: 44, fontVariant: ['tabular-nums'] },
  txnAmount: { color: colors.text, fontSize: 13, flex: 1, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: space.sm },
  action: {
    paddingHorizontal: space.md,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPrimary: { flex: 1, backgroundColor: colors.accentSoft, borderColor: colors.accentMuted },
  actionLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  actionLabelPrimary: { color: colors.accent },
  more: { paddingVertical: space.md, alignItems: 'center' },
  moreLabel: { color: colors.accent, fontWeight: '600' },
  allDone: { alignItems: 'center', paddingVertical: space.xl, gap: space.sm },
  bigTick: {
    color: colors.bg,
    backgroundColor: colors.accent,
    width: 56,
    height: 56,
    borderRadius: 28,
    textAlign: 'center',
    lineHeight: 56,
    fontSize: 28,
    fontWeight: '900',
    overflow: 'hidden',
  },
  allDoneLabel: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
