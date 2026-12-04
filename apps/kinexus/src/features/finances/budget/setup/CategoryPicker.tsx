import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';

import { IGNORE, linePath, type WizardLine } from './setup-model';

export type PickerTarget = {
  title: string;
  amount?: string;
  suggestedId?: string | null;
  kind: 'income' | 'expense';
  allowIgnore?: boolean;
  /** Money in: spending categories are offered too, as a refund against them. */
  allowRefund?: boolean;
};

/**
 * Pick where a shop (or one transaction) goes. Search filters the tree; a name that
 * doesn't exist yet can be created at the top level or under any category.
 */
export function CategoryPicker({
  target,
  lines,
  recentIds,
  onPick,
  onCreate,
  onClose,
}: {
  target: PickerTarget;
  lines: readonly WizardLine[];
  recentIds: readonly string[];
  onPick: (lineId: string) => void;
  onCreate: (name: string, parentId: string | null) => string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [subFor, setSubFor] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const refund = Boolean(target.allowRefund);
  const pool = useMemo(
    () => lines.filter((line) => line.kind === target.kind || (refund && line.kind === 'expense')),
    [lines, refund, target.kind],
  );
  const parents = pool.filter((line) => !line.parentId);
  const expenseParents = parents.filter((line) => line.kind === 'expense' && !line.capture);
  const firstRefundParent = refund ? parents.find((line) => line.kind === 'expense')?.id : undefined;
  const q = query.trim().toLowerCase();
  const matches = q
    ? pool.filter((line) => line.name.toLowerCase().includes(q) || linePath(pool, line.id).toLowerCase().includes(q))
    : [];
  const exact = pool.some((line) => line.name.trim().toLowerCase() === q);
  const quick = [target.suggestedId, ...recentIds].filter(
    (id, index, all): id is string => Boolean(id) && all.indexOf(id) === index && pool.some((line) => line.id === id),
  ).slice(0, 4);

  const create = (name: string, parentId: string | null) => {
    const clean = name.trim();
    if (!clean) return;
    onPick(onCreate(clean, parentId));
  };

  const row = (line: WizardLine, child = false) => (
    <View key={line.id} style={[p.row, child && p.childRow]}>
      <Pressable style={({ pressed }) => [p.rowMain, pressed && p.pressed]} onPress={() => onPick(line.id)}>
        <Text style={[p.rowLabel, child && p.childLabel]} numberOfLines={1}>
          {line.name}
        </Text>
      </Pressable>
      {!child && !line.capture && line.kind === 'expense' ? (
        <Pressable
          hitSlop={6}
          accessibilityLabel={`Add subcategory to ${line.name}`}
          onPress={() => {
            setSubFor(subFor === line.id ? null : line.id);
            setSubName('');
          }}
          style={p.plus}>
          <Text style={p.plusLabel}>＋</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={p.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={p.sheet}>
        <View style={p.head}>
          <View style={p.headText}>
            <Text style={p.title} numberOfLines={1}>
              {target.title}
            </Text>
            {target.amount ? <Text style={p.amount}>{target.amount}</Text> : null}
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={p.close}>✕</Text>
          </Pressable>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search or create"
          placeholderTextColor={colors.textDim}
          style={p.search}
          autoCorrect={false}
        />
        <ScrollView style={p.body} keyboardShouldPersistTaps="handled">
          {q ? (
            <>
              {matches.map((line) => (
                <Pressable key={line.id} style={({ pressed }) => [p.row, p.rowMain, pressed && p.pressed]} onPress={() => onPick(line.id)}>
                  <Text style={p.rowLabel}>{linePath(pool, line.id)}</Text>
                </Pressable>
              ))}
              {!exact ? (
                <View style={p.create}>
                  <Pressable style={({ pressed }) => [p.createBtn, pressed && p.pressed]} onPress={() => create(query, null)}>
                    <Text style={p.createLabel}>＋ Create “{query.trim()}”</Text>
                  </Pressable>
                  {target.kind === 'expense' || refund ? (
                    <View style={p.under}>
                      <Text style={p.underLabel}>under</Text>
                      {expenseParents.map((parent) => (
                        <Pressable key={parent.id} style={p.underChip} onPress={() => create(query, parent.id)}>
                          <Text style={p.underChipLabel}>{parent.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : (
            <>
              {quick.length > 0 ? (
                <View style={p.quick}>
                  {quick.map((id, index) => (
                    <Pressable
                      key={id}
                      onPress={() => onPick(id)}
                      style={({ pressed }) => [p.quickChip, index === 0 && id === target.suggestedId && p.quickSuggested, pressed && p.pressed]}>
                      <Text style={[p.quickLabel, index === 0 && id === target.suggestedId && p.quickLabelOn]} numberOfLines={1}>
                        {index === 0 && id === target.suggestedId ? '✓ ' : ''}
                        {linePath(pool, id)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {parents.map((parent) => (
                <View key={parent.id}>
                  {parent.id === firstRefundParent ? <Text style={p.section}>Refund against</Text> : null}
                  {row(parent)}
                  {pool.filter((line) => line.parentId === parent.id).map((child) => row(child, true))}
                  {subFor === parent.id ? (
                    <View style={[p.row, p.childRow]}>
                      <TextInput
                        autoFocus
                        value={subName}
                        onChangeText={setSubName}
                        placeholder={`New under ${parent.name}`}
                        placeholderTextColor={colors.textDim}
                        style={p.subInput}
                        onSubmitEditing={() => create(subName, parent.id)}
                        returnKeyType="done"
                      />
                      <Pressable onPress={() => create(subName, parent.id)} style={p.plus}>
                        <Text style={p.plusLabel}>✓</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
            </>
          )}
          {target.allowIgnore ? (
            <Pressable style={({ pressed }) => [p.ignore, pressed && p.pressed]} onPress={() => onPick(IGNORE)}>
              <Text style={p.ignoreLabel}>Ignore</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const p = StyleSheet.create({
  pressed: { opacity: 0.7 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end', zIndex: 20 },
  sheet: {
    maxHeight: '82%',
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingTop: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.md, flexShrink: 0 },
  headText: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  amount: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  close: { color: colors.textMuted, fontSize: 18, padding: 4 },
  search: {
    margin: space.md,
    marginBottom: space.sm,
    height: 44,
    minHeight: 44,
    flexShrink: 0,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
    paddingHorizontal: space.md,
    fontSize: 15,
  },
  body: { flexShrink: 1, paddingHorizontal: space.md, paddingBottom: space.lg },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.sm },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    maxWidth: '100%',
  },
  quickSuggested: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  quickLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  quickLabelOn: { color: colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, minHeight: 46 },
  rowMain: { flex: 1, paddingVertical: 12 },
  rowLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  childRow: { paddingLeft: space.lg },
  childLabel: { fontWeight: '400', color: colors.textMuted },
  plus: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  plusLabel: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  subInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  create: { marginTop: space.sm, gap: space.sm },
  createBtn: { paddingVertical: 12, paddingHorizontal: space.md, borderRadius: radius.sm, backgroundColor: colors.accentSoft },
  createLabel: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  under: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs },
  underLabel: { color: colors.textDim, fontSize: 13, marginRight: 2 },
  underChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  underChipLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  section: { color: colors.textDim, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: space.md, marginBottom: 2 },
  ignore: { marginTop: space.md, paddingVertical: 12, alignItems: 'center' },
  ignoreLabel: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
});
