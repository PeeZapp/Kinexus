import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { REPEAT_CYCLES, type FinanceBudgetLine, type MerchantRuleDraft, type RepeatCycle } from '@kinexus/domain';

import { colors, radius, space } from '@/src/features/shell/theme';

import { BILL_CADENCE_LABELS, BILL_CADENCES, isDayCycle, linePath, money, PAY_CYCLE_LABELS, shopName, todayIso } from '../setup/setup-model';
import { logoColor } from '../setup/SortScreen';
import { Chip, DateStepper, InlineInput, MoneyInput, Seg, Tile, Tiles, ui } from '../setup/wizard-ui';
import {
  billCadence,
  billNextDue,
  budgetSummary,
  childrenOf,
  monthly,
  pickerLines,
  topLevel,
  withBillCadence,
  type EditSection,
} from './edit-model';

type Lines = FinanceBudgetLine[];
type SetLines = (fn: (lines: Lines) => Lines) => void;

const patch = (id: string, changes: Partial<FinanceBudgetLine>) => (lines: Lines) =>
  lines.map((line) => (line.id === id ? { ...line, ...changes } : line));

// ---------------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------------

/** Section title with an optional ＋ on the right. */
export function Heading({ title, sub, onAdd, addLabel }: { title: string; sub?: string; onAdd?: () => void; addLabel?: string }) {
  return (
    <View style={s.heading}>
      <View style={s.headingText}>
        <Text style={ui.title}>{title}</Text>
        {sub ? <Text style={ui.titleSub}>{sub}</Text> : null}
      </View>
      {onAdd ? (
        <Pressable onPress={onAdd} accessibilityLabel={addLabel ?? 'Add'} style={({ pressed }) => [s.plus, pressed && ui.pressed]}>
          <Text style={s.plusLabel}>＋</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Money field over a number; keeps what's typed (e.g. "12.") until it parses. */
export function AmountField({ value, onChange, approx, width }: { value: number; onChange: (n: number) => void; approx?: boolean; width?: number }) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => {
    if ((Number(text) || 0) !== value) setText(value ? String(value) : '');
    // Only resync when the value changes from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <MoneyInput
      value={text}
      approx={approx}
      width={width}
      onChangeText={(next) => {
        setText(next);
        onChange(Math.max(0, Number(next) || 0));
      }}
    />
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityLabel={label} style={({ pressed }) => [s.x, pressed && ui.pressed]}>
      <Text style={s.xLabel}>✕</Text>
    </Pressable>
  );
}

export function SummaryStrip({ lines, currency }: { lines: readonly FinanceBudgetLine[]; currency: string }) {
  const sum = budgetSummary(lines);
  return (
    <View style={s.strip}>
      <Stat label="Income" value={money(sum.income, currency)} />
      <Stat label="Spending" value={money(sum.spending, currency)} />
      <Stat label="Left over" value={money(sum.left, currency)} warn={sum.left < 0} />
    </View>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, warn && { color: colors.danger }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------------
// Hub
// ---------------------------------------------------------------------------------

export type HubRow = { section: Exclude<EditSection, 'hub'>; icon: string; title: string; status: string; warn?: boolean };

export function Hub({
  lines,
  currency,
  rows,
  onOpen,
  onRedo,
}: {
  lines: readonly FinanceBudgetLine[];
  currency: string;
  rows: readonly HubRow[];
  onOpen: (section: Exclude<EditSection, 'hub'>) => void;
  onRedo: () => void;
}) {
  return (
    <>
      <Heading title="Edit budget" />
      <SummaryStrip lines={lines} currency={currency} />
      <View style={ui.card}>
        {rows.map((row, index) => (
          <Pressable
            key={row.section}
            onPress={() => onOpen(row.section)}
            style={({ pressed }) => [s.hubRow, index > 0 && s.rowLine, pressed && { backgroundColor: colors.bgHover }]}>
            <Text style={s.hubIcon}>{row.icon}</Text>
            <View style={s.hubText}>
              <Text style={s.hubTitle}>{row.title}</Text>
              <Text style={[s.hubStatus, row.warn && { color: colors.warning }]} numberOfLines={1}>
                {row.status}
              </Text>
            </View>
            {row.warn ? <View style={s.dot} /> : null}
            <Text style={s.chev}>›</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={onRedo} style={({ pressed }) => [s.redo, pressed && ui.pressed]}>
        <Text style={s.redoLabel}>Redo setup</Text>
      </Pressable>
    </>
  );
}

// ---------------------------------------------------------------------------------
// Income
// ---------------------------------------------------------------------------------

export function IncomeEditor({
  lines,
  setLines,
  currency,
  onAdd,
  onRemove,
}: {
  lines: Lines;
  setLines: SetLines;
  currency: string;
  onAdd: () => void;
  onRemove: (line: FinanceBudgetLine) => void;
}) {
  const income = topLevel(lines, 'income');
  return (
    <>
      <Heading title="Income" onAdd={onAdd} addLabel="Add income" />
      {income.map((line) => {
        const cycle: RepeatCycle = line.repeatCycle ?? 'monthly';
        return (
          <View key={line.id} style={s.block}>
            <View style={s.blockHead}>
              <View style={s.avatar}>
                <Text style={s.avatarLabel}>{(line.name.trim()[0] ?? '?').toUpperCase()}</Text>
              </View>
              <InlineInput value={line.name} placeholder="Name" onChangeText={(name) => setLines(patch(line.id, { name }))} />
              {income.length > 1 ? <RemoveButton label={`Remove ${line.name}`} onPress={() => onRemove(line)} /> : null}
            </View>
            <View style={s.chips}>
              {REPEAT_CYCLES.map((key) => (
                <Chip
                  key={key}
                  small
                  label={PAY_CYCLE_LABELS[key]}
                  on={cycle === key}
                  onPress={() => setLines(patch(line.id, { repeatCycle: key, repeatAnchorDate: line.repeatAnchorDate ?? todayIso() }))}
                />
              ))}
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Next payday</Text>
              <DateStepper
                value={line.repeatAnchorDate ?? todayIso()}
                onChange={(iso) => setLines(patch(line.id, { repeatAnchorDate: iso, repeatCycle: cycle }))}
              />
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Take-home pay</Text>
              <AmountField value={line.planned} onChange={(planned) => setLines(patch(line.id, { planned }))} width={130} />
            </View>
            <Text style={s.hint}>{money(monthly(line), currency)} a month</Text>
          </View>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------------

export function CategoriesEditor({
  lines,
  setLines,
  currency,
  focusId,
  confirmId,
  spentFor,
  onAdd,
  onAddSub,
  onRemove,
  onConfirm,
  onKeep,
}: {
  lines: Lines;
  setLines: SetLines;
  currency: string;
  focusId: string | null;
  confirmId: string | null;
  spentFor: (lineId: string) => number;
  onAdd: () => void;
  onAddSub: (parentId: string, name: string) => void;
  onRemove: (line: FinanceBudgetLine) => void;
  onConfirm: (line: FinanceBudgetLine) => void;
  onKeep: () => void;
}) {
  const cats = topLevel(lines, 'expense');
  const [subFor, setSubFor] = useState<string | null>(null);
  const [subName, setSubName] = useState('');

  const move = (index: number, dir: -1 | 1) => {
    const a = cats[index];
    const b = cats[index + dir];
    if (!a || !b) return;
    setLines((current) => current.map((line) => (line.id === a.id ? { ...line, position: b.position } : line.id === b.id ? { ...line, position: a.position } : line)));
  };

  const commitSub = (parentId: string) => {
    const name = subName.trim();
    if (name) onAddSub(parentId, name);
    setSubName('');
    setSubFor(null);
  };

  return (
    <>
      <Heading title="Categories" onAdd={onAdd} addLabel="Add category" />
      <View style={ui.card}>
        {cats.map((cat, index) => {
          const subs = childrenOf(lines, cat.id);
          const total = subs.length > 0 ? subs.reduce((sum, sub) => sum + monthly(sub), 0) : monthly(cat);
          return (
            <View key={cat.id} style={[s.cat, index > 0 && s.rowLine]}>
              <View style={s.catRow}>
                <View style={s.grip}>
                  <Pressable onPress={() => move(index, -1)} disabled={index === 0} hitSlop={4} accessibilityLabel="Move up">
                    <Text style={[s.gripLabel, index === 0 && s.gripOff]}>▲</Text>
                  </Pressable>
                  <Pressable onPress={() => move(index, 1)} disabled={index === cats.length - 1} hitSlop={4} accessibilityLabel="Move down">
                    <Text style={[s.gripLabel, index === cats.length - 1 && s.gripOff]}>▼</Text>
                  </Pressable>
                </View>
                <InlineInput
                  value={cat.name}
                  placeholder="Category name"
                  autoFocus={focusId === cat.id}
                  onChangeText={(name) => setLines(patch(cat.id, { name }))}
                />
                <Text style={s.meta}>{money(total, currency)}/mo</Text>
                <RemoveButton label={`Remove ${cat.name}`} onPress={() => onRemove(cat)} />
              </View>
              {confirmId === cat.id ? (
                <View style={s.confirm}>
                  <Text style={s.confirmText}>
                    <Text style={s.bold}>{cat.name}</Text> has {money(spentFor(cat.id), currency)} spent this month.
                  </Text>
                  <View style={s.confirmActs}>
                    <Pressable onPress={() => onConfirm(cat)} style={[s.confirmBtn, s.confirmDanger]}>
                      <Text style={[s.confirmBtnLabel, { color: colors.danger }]}>Remove · move to Other</Text>
                    </Pressable>
                    <Pressable onPress={onKeep} style={s.confirmBtn}>
                      <Text style={s.confirmBtnLabel}>Keep</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
              <View style={s.subs}>
                {subs.map((sub) => (
                  <View key={sub.id} style={s.sub}>
                    <Text style={s.subLabel}>{sub.name}</Text>
                    <Pressable onPress={() => onRemove(sub)} hitSlop={6} accessibilityLabel={`Remove ${sub.name}`}>
                      <Text style={s.subX}>✕</Text>
                    </Pressable>
                  </View>
                ))}
                {subFor === cat.id ? (
                  <TextInput
                    autoFocus
                    value={subName}
                    onChangeText={setSubName}
                    placeholder="Subcategory"
                    placeholderTextColor={colors.textDim}
                    onSubmitEditing={() => commitSub(cat.id)}
                    onBlur={() => commitSub(cat.id)}
                    style={[s.sub, s.subInput]}
                  />
                ) : (
                  <Pressable
                    onPress={() => {
                      setSubFor(cat.id);
                      setSubName('');
                    }}
                    accessibilityLabel={`Add subcategory to ${cat.name}`}
                    style={[s.sub, s.subAdd]}>
                    <Text style={s.subAddLabel}>＋</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------------

export function BillsEditor({
  lines,
  setLines,
  currency,
  onAdd,
  onRemove,
}: {
  lines: Lines;
  setLines: SetLines;
  currency: string;
  onAdd: () => void;
  onRemove: (line: FinanceBudgetLine) => void;
}) {
  const wl = pickerLines(lines);
  const bills = lines
    .filter((line) => line.isBill && line.kind === 'expense' && !line.captureSurplus)
    .map((line) => ({ line, path: linePath(wl, line.id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  let lastRoot = '';
  return (
    <>
      <Heading title="Bills" onAdd={onAdd} addLabel="Add bill" />
      {bills.length === 0 ? <Text style={s.empty}>No bills yet</Text> : null}
      {bills.map(({ line, path }) => {
        const root = path.split(' › ')[0] ?? '';
        const showRoot = line.parentId ? root !== lastRoot : false;
        lastRoot = line.parentId ? root : '';
        const cadence = billCadence(line);
        const nextDue = billNextDue(line);
        const dd = line.autoApply;
        const varies = Boolean(line.amountVaries);
        return (
          <View key={line.id}>
            {showRoot ? <Text style={[ui.label, s.groupLabel]}>{root}</Text> : null}
            <View style={s.block}>
              <View style={s.blockHead}>
                <InlineInput value={line.name} placeholder="Bill name" onChangeText={(name) => setLines(patch(line.id, { name }))} />
                <RemoveButton label={`${line.name} is not a bill`} onPress={() => onRemove(line)} />
              </View>
              <View style={s.billMeta}>
                <AmountField value={line.planned} approx={varies} onChange={(planned) => setLines(patch(line.id, { planned }))} />
                <Text style={s.hint}>≈ {money(monthly(line), currency)} a month</Text>
              </View>
              <View style={s.chips}>
                {BILL_CADENCES.map((key) => (
                  <Chip
                    key={key}
                    small
                    label={BILL_CADENCE_LABELS[key]}
                    on={cadence === key}
                    onPress={() => setLines((current) => current.map((item) => (item.id === line.id ? withBillCadence(item, key, nextDue) : item)))}
                  />
                ))}
              </View>
              {cadence !== 'monthly' ? (
                <View style={s.field}>
                  <Text style={s.fieldLabel}>Next due</Text>
                  <DateStepper
                    value={nextDue}
                    byMonth={!isDayCycle(cadence)}
                    onChange={(iso) => setLines((current) => current.map((item) => (item.id === line.id ? withBillCadence(item, cadence, iso) : item)))}
                  />
                </View>
              ) : null}
              <View style={s.segs}>
                <View style={s.segWrap}>
                  <Seg
                    options={[
                      ['dd', 'Direct debit'],
                      ['manual', 'Manual'],
                    ]}
                    value={dd ? 'dd' : 'manual'}
                    onChange={(value) => setLines(patch(line.id, { autoApply: value === 'dd' }))}
                  />
                </View>
                <View style={s.segWrap}>
                  <Seg
                    options={[
                      ['fixed', 'Fixed'],
                      ['varies', 'Varies'],
                    ]}
                    value={varies ? 'varies' : 'fixed'}
                    onChange={(value) => setLines(patch(line.id, { amountVaries: value === 'varies' }))}
                  />
                </View>
              </View>
              <View style={s.result}>
                <View style={s.resultDot} />
                <Text style={s.resultLabel}>
                  {dd ? (varies ? 'Waits for the real charge from your bank' : 'Matched to the bank charge each time') : 'Reminds you when it’s due'}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------------

export function AmountsEditor({
  lines,
  setLines,
  currency,
  averages,
}: {
  lines: Lines;
  setLines: SetLines;
  currency: string;
  averages: ReadonlyMap<string, number>;
}) {
  const cats = topLevel(lines, 'expense');
  const row = (line: FinanceBudgetLine, child: boolean, first: boolean) => {
    const avg = averages.get(line.id);
    const up = avg != null && avg > monthly(line) * 1.1;
    const cadence = line.isBill ? billCadence(line) : null;
    const note = [cadence && cadence !== 'monthly' ? BILL_CADENCE_LABELS[cadence] : null, avg != null ? `avg ${money(avg, currency)}` : null]
      .filter(Boolean)
      .join(' · ');
    return (
      <View key={line.id} style={[s.amtRow, child && s.amtChild, !first && s.rowLine]}>
        <View style={s.amtName}>
          <Text style={s.amtTitle} numberOfLines={1}>
            {line.name}
          </Text>
          {note ? <Text style={[s.amtNote, up && { color: colors.warning }]}>{note}</Text> : null}
        </View>
        <AmountField value={line.planned} approx={Boolean(line.amountVaries)} onChange={(planned) => setLines(patch(line.id, { planned }))} />
      </View>
    );
  };
  let first = true;
  return (
    <>
      <Heading title="Amounts" sub={averages.size > 0 ? 'Averages from the last 3 months' : undefined} />
      <SummaryStrip lines={lines} currency={currency} />
      <View style={ui.card}>
        {cats.map((cat) => {
          const subs = childrenOf(lines, cat.id);
          const isFirst = first;
          first = false;
          if (subs.length === 0) return row(cat, false, isFirst);
          return (
            <View key={cat.id}>
              <View style={[s.amtRow, !isFirst && s.rowLine]}>
                <Text style={[s.amtTitle, { flex: 1 }]}>{cat.name}</Text>
                <Text style={s.meta}>{money(subs.reduce((sum, sub) => sum + monthly(sub), 0), currency)}/mo</Text>
              </View>
              {subs.map((sub) => row(sub, true, false))}
            </View>
          );
        })}
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------------
// Shops
// ---------------------------------------------------------------------------------

export type ShopFilter = 'all' | 'sorted' | 'ignored';

export function ShopsEditor({
  rules,
  lines,
  counts,
  query,
  filter,
  onQuery,
  onFilter,
  onPick,
  onForget,
}: {
  rules: readonly MerchantRuleDraft[];
  lines: readonly FinanceBudgetLine[];
  counts: ReadonlyMap<string, number>;
  query: string;
  filter: ShopFilter;
  onQuery: (q: string) => void;
  onFilter: (f: ShopFilter) => void;
  onPick: (merchantKey: string) => void;
  onForget: (rule: MerchantRuleDraft) => void;
}) {
  const wl = pickerLines(lines);
  const q = query.trim().toLowerCase();
  const list = rules
    .map((rule) => ({ rule, name: shopName({ merchantKey: rule.merchantKey, sample: rule.merchantKey }), path: rule.lineId ? linePath(wl, rule.lineId) : '' }))
    .filter(({ rule }) => filter === 'all' || (filter === 'ignored') === (rule.action === 'ignore'))
    .filter(({ name, path }) => !q || name.toLowerCase().includes(q) || path.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Heading title="Shops" />
      <View style={s.search}>
        <Text style={s.searchIcon}>⌕</Text>
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder="Search shops or categories"
          placeholderTextColor={colors.textDim}
          style={s.searchInput}
          autoCorrect={false}
        />
      </View>
      <View style={[s.chips, { marginBottom: space.md }]}>
        {(
          [
            ['all', 'All'],
            ['sorted', 'Sorted'],
            ['ignored', 'Ignored'],
          ] as const
        ).map(([key, label]) => (
          <Chip key={key} small label={label} on={filter === key} onPress={() => onFilter(key)} />
        ))}
      </View>
      <View style={ui.card}>
        {list.length === 0 ? <Text style={[s.empty, { padding: space.md }]}>No shops</Text> : null}
        {list.map(({ rule, name, path }, index) => {
          const count = counts.get(rule.merchantKey) ?? 0;
          const tag = rule.action === 'ignore' ? 'Ignored' : path.split(' › ').pop() || 'Pick';
          return (
            <View key={rule.merchantKey} style={[s.shopRow, index > 0 && s.rowLine]}>
              <View style={[s.logo, { backgroundColor: logoColor(rule.merchantKey) }]}>
                <Text style={s.logoLabel}>{(name[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={s.amtName}>
                <Text style={s.amtTitle} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={s.amtNote}>
                  {count} transaction{count === 1 ? '' : 's'}
                </Text>
              </View>
              <Pressable onPress={() => onPick(rule.merchantKey)} style={({ pressed }) => [s.tag, rule.action === 'ignore' && s.tagIgnored, pressed && ui.pressed]}>
                <Text style={[s.tagLabel, rule.action === 'ignore' && { color: colors.textMuted }]} numberOfLines={1}>
                  {tag}
                </Text>
              </Pressable>
              <RemoveButton label={`Forget ${name}`} onPress={() => onForget(rule)} />
            </View>
          );
        })}
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------------
// Leftover
// ---------------------------------------------------------------------------------

export function LeftoverEditor({ choice, onChoose }: { choice: 'savings' | 'buffer'; onChoose: (choice: 'savings' | 'buffer') => void }) {
  return (
    <>
      <Heading title="Where should leftover money go?" />
      <Tiles>
        <Tile row radio icon="🐷" label="Savings & investments" on={choice === 'savings'} onPress={() => onChoose('savings')} />
        <Tile row radio icon="🛟" label="Keep as a buffer" on={choice === 'buffer'} onPress={() => onChoose('buffer')} />
      </Tiles>
    </>
  );
}

const s = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginBottom: space.md },
  headingText: { flex: 1, gap: 4 },
  plus: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  plusLabel: { color: colors.accent, fontSize: 22, fontWeight: '700', lineHeight: 26 },
  strip: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  stat: { flex: 1, backgroundColor: colors.bgCard, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.sm, gap: 2 },
  statLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hubRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  hubIcon: { fontSize: 20, width: 28, textAlign: 'center' },
  hubText: { flex: 1, gap: 2 },
  hubTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  hubStatus: { color: colors.textMuted, fontSize: 13 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warning },
  chev: { color: colors.textDim, fontSize: 22 },
  redo: { marginTop: space.lg, alignItems: 'center', paddingVertical: space.sm },
  redoLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  block: { backgroundColor: colors.bgCard, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm, marginBottom: space.md },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarLabel: { color: colors.accent, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  fieldLabel: { color: colors.textMuted, fontSize: 14 },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: 'right' },
  x: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  xLabel: { color: colors.textDim, fontSize: 15 },
  cat: { padding: space.sm, paddingRight: space.xs, gap: space.xs },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grip: { gap: 2, alignItems: 'center', width: 22 },
  gripLabel: { color: colors.textMuted, fontSize: 10 },
  gripOff: { opacity: 0.25 },
  meta: { color: colors.textMuted, fontSize: 13, fontVariant: ['tabular-nums'] },
  confirm: { backgroundColor: colors.dangerBg, borderRadius: radius.sm, padding: space.sm, gap: space.sm, marginLeft: 30, marginRight: space.xs },
  confirmText: { color: colors.text, fontSize: 13 },
  bold: { fontWeight: '700' },
  confirmActs: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  confirmBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  confirmDanger: { borderColor: colors.danger },
  confirmBtnLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  subs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 30 },
  sub: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  subLabel: { color: colors.text, fontSize: 13 },
  subX: { color: colors.textDim, fontSize: 11 },
  subAdd: { borderStyle: 'dashed', minWidth: 36, justifyContent: 'center' },
  subAddLabel: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  subInput: { color: colors.text, fontSize: 13, minWidth: 120, borderColor: colors.accent },
  empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: space.md },
  groupLabel: { marginTop: space.xs, marginBottom: space.sm },
  billMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  segs: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  segWrap: { flexGrow: 1, flexBasis: 160 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resultDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  resultLabel: { color: colors.textMuted, fontSize: 13 },
  amtRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 10 },
  amtChild: { paddingLeft: space.lg + space.sm },
  amtName: { flex: 1, minWidth: 0, gap: 2 },
  amtTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  amtNote: { color: colors.textMuted, fontSize: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    marginBottom: space.sm,
  },
  searchIcon: { color: colors.textDim, fontSize: 18 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 0 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingRight: space.xs, paddingVertical: 10 },
  logo: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  logoLabel: { color: '#fff', fontWeight: '700' },
  tag: { maxWidth: 130, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.accentSoft },
  tagIgnored: { backgroundColor: colors.bgHover },
  tagLabel: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
