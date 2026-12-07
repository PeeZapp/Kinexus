import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FinanceBudgetLine, FinanceBudgetLineKind, StatementAssignment } from '@kinexus/domain';

import { colors, radius, space } from '@/src/features/shell/theme';

type PickableLine = Pick<FinanceBudgetLine, 'id' | 'name' | 'kind' | 'parentId'>;

export function BudgetCategoryTreePicker({
  lines,
  kinds,
  selectedId = null,
  ignoreSelected = false,
  showIgnore = true,
  onPick,
  onIgnore,
}: {
  lines: readonly PickableLine[];
  /** When set, only these kinds appear at the top level. */
  kinds?: readonly FinanceBudgetLineKind[];
  selectedId?: string | null;
  ignoreSelected?: boolean;
  showIgnore?: boolean;
  onPick: (assignment: Extract<StatementAssignment, { kind: FinanceBudgetLineKind }>) => void;
  onIgnore?: () => void;
}) {
  const [parentId, setParentId] = useState<string | null>(null);
  const pool = useMemo(() => {
    if (!kinds || kinds.length === 0) return lines;
    const allowed = new Set(kinds);
    return lines.filter((line) => allowed.has(line.kind));
  }, [kinds, lines]);
  const parents = useMemo(() => {
    const top = pool.filter((line) => !line.parentId);
    return [...top].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'expense' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [pool]);
  const openParent = parentId ? parents.find((line) => line.id === parentId) ?? null : null;
  const children = useMemo(() => {
    if (!parentId) return [];
    return pool
      .filter((line) => line.parentId === parentId)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [pool, parentId]);

  const pickLine = (line: PickableLine) => onPick({ kind: line.kind, name: line.name });
  const expenseParents = parents.filter((line) => line.kind === 'expense');
  const incomeParents = parents.filter((line) => line.kind === 'income');
  const showExpenseLabel = expenseParents.length > 0 && incomeParents.length > 0;
  const showIncomeLabel = expenseParents.length > 0 && incomeParents.length > 0;

  if (openParent) {
    return (
      <View style={styles.catStack}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to categories"
          onPress={() => setParentId(null)}
          style={({ pressed }) => [styles.catBack, pressed && styles.listRowPressed]}>
          <Text style={styles.catBackLabel}>← Categories</Text>
        </Pressable>
        <View style={styles.pickerSectionBody}>
          <CategoryListRow
            label={openParent.name}
            selected={selectedId === openParent.id}
            last={children.length === 0}
            onPress={() => pickLine(openParent)}
          />
          {children.map((child, index) => (
            <CategoryListRow
              key={child.id}
              label={child.name}
              selected={selectedId === child.id}
              last={index === children.length - 1}
              onPress={() => pickLine(child)}
            />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.catStack}>
      {expenseParents.length > 0 ? (
        <CategorySection
          label={showExpenseLabel ? 'Expenses' : undefined}
          lines={expenseParents}
          allLines={pool}
          selectedId={selectedId}
          onOpen={setParentId}
          onPick={pickLine}
        />
      ) : null}
      {incomeParents.length > 0 ? (
        <CategorySection
          label={showIncomeLabel ? 'Income' : undefined}
          lines={incomeParents}
          allLines={pool}
          selectedId={selectedId}
          onOpen={setParentId}
          onPick={pickLine}
        />
      ) : null}
      {showIgnore && onIgnore ? (
        <View style={styles.pickerSectionBody}>
          <CategoryListRow label="Ignore / transfer" selected={ignoreSelected} last muted onPress={onIgnore} />
        </View>
      ) : null}
    </View>
  );
}

function CategorySection({
  label,
  lines,
  allLines,
  selectedId,
  onOpen,
  onPick,
}: {
  label?: string;
  lines: readonly PickableLine[];
  allLines: readonly PickableLine[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  onPick: (line: PickableLine) => void;
}) {
  return (
    <View style={styles.pickerSection}>
      {label ? <Text style={styles.pickerSectionLabel}>{label}</Text> : null}
      <View style={styles.pickerSectionBody}>
        {lines.map((line, index) => {
          const hasChildren = allLines.some((item) => item.parentId === line.id);
          const selectedHere =
            selectedId === line.id ||
            (selectedId != null && allLines.some((item) => item.id === selectedId && item.parentId === line.id));
          return (
            <CategoryListRow
              key={line.id}
              label={line.name}
              selected={selectedHere}
              last={index === lines.length - 1}
              chevron={hasChildren}
              onPress={() => (hasChildren ? onOpen(line.id) : onPick(line))}
            />
          );
        })}
      </View>
    </View>
  );
}

function CategoryListRow({
  label,
  selected,
  last,
  chevron,
  muted,
  onPress,
}: {
  label: string;
  selected?: boolean;
  last?: boolean;
  chevron?: boolean;
  muted?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.listRow,
        last && styles.listRowLast,
        selected && styles.listRowOn,
        pressed && styles.listRowPressed,
      ]}>
      <Text
        style={[styles.listRowLabel, muted && styles.listRowLabelMuted, selected && styles.listRowLabelOn]}
        numberOfLines={1}>
        {label}
      </Text>
      {chevron ? <Text style={styles.listChevron}>›</Text> : null}
      {!chevron && selected ? <Text style={styles.listCheck}>✓</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  catStack: { gap: space.md },
  catBack: { alignSelf: 'flex-start', paddingVertical: 4 },
  catBackLabel: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  pickerSection: { gap: 6 },
  pickerSectionLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  pickerSectionBody: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.bgCard,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  listRowLast: { borderBottomWidth: 0 },
  listRowOn: { backgroundColor: colors.accentSoft },
  listRowPressed: { opacity: 0.88 },
  listRowLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  listRowLabelMuted: { color: colors.textMuted, fontWeight: '600' },
  listRowLabelOn: { color: colors.accent },
  listChevron: { color: colors.textDim, fontSize: 22, fontWeight: '400', lineHeight: 22 },
  listCheck: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
