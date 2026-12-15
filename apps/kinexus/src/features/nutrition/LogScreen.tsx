import type { FoodLogDraft, FoodLogEntry, FoodLogSource } from '@kinexus/domain';
import { draftFromMacros, pctOfGoal } from '@kinexus/domain';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { paramString } from '@/src/features/alerts/alert-href';
import { Btn } from '@/src/features/household/ui';
import { formatLogDay, shiftIsoDate, todayIso } from '@/src/features/nutrition/dates';
import { FoodLogSheet } from '@/src/features/nutrition/FoodLogSheet';
import {
  useDayProgress,
  useFoodLogMutations,
  useNutritionPerson,
} from '@/src/features/nutrition/use-nutrition';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';

function asSource(value: string | null): FoodLogSource {
  if (
    value === 'catalog' ||
    value === 'barcode' ||
    value === 'ai_text' ||
    value === 'ai_photo' ||
    value === 'plan_meal' ||
    value === 'mcp'
  ) {
    return value;
  }
  return 'manual';
}

export function LogScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{
    logName?: string | string[];
    calories?: string | string[];
    protein?: string | string[];
    carbs?: string | string[];
    fat?: string | string[];
    source?: string | string[];
    slotKey?: string | string[];
    recipeId?: string | string[];
  }>();
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const person = useNutritionPerson();
  const [day, setDay] = useState(todayIso);
  const { log, progress } = useDayProgress(day);
  const mutations = useFoodLogMutations(day);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<FoodLogEntry | null>(null);
  const [handoff, setHandoff] = useState<FoodLogDraft | null>(null);

  const handoffName = paramString(params.logName);
  const handoffCalories = paramString(params.calories);
  const handoffProtein = paramString(params.protein);
  const handoffCarbs = paramString(params.carbs);
  const handoffFat = paramString(params.fat);
  const handoffSource = paramString(params.source);
  const handoffSlot = paramString(params.slotKey);
  const handoffRecipe = paramString(params.recipeId);

  useEffect(() => {
    if (!handoffName) return;
    setHandoff(
      draftFromMacros(asSource(handoffSource), {
        name: handoffName,
        calories: Number(handoffCalories || 0),
        protein: Number(handoffProtein || 0),
        carbs: Number(handoffCarbs || 0),
        fat: Number(handoffFat || 0),
        slotKey: handoffSlot,
        recipeId: handoffRecipe,
      }),
    );
    setEditing(null);
    setSheetOpen(true);
    router.setParams({
      logName: undefined,
      calories: undefined,
      protein: undefined,
      carbs: undefined,
      fat: undefined,
      source: undefined,
      slotKey: undefined,
      recipeId: undefined,
    });
  }, [
    handoffCalories,
    handoffCarbs,
    handoffFat,
    handoffName,
    handoffProtein,
    handoffRecipe,
    handoffSlot,
    handoffSource,
    router,
  ]);

  async function saveDraft(draft: FoodLogDraft) {
    if (editing) {
      await mutations.update.mutateAsync({ id: editing.id, draft });
      setEditing(null);
      return;
    }
    await mutations.create.mutateAsync(draft);
    setHandoff(null);
  }

  if (!person) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Link your profile to a household person</Text>
        <Text style={styles.emptyBody}>Nutrition logs are personal. Connect yourself under Household → People.</Text>
      </View>
    );
  }

  return (
    <>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          desktop && styles.contentDesktop,
          { paddingBottom: insets.bottom + 32 },
        ]}>
        <View style={styles.dayRow}>
          <Pressable onPress={() => setDay((d) => shiftIsoDate(d, -1))} hitSlop={8} accessibilityRole="button">
            <Text style={styles.dayNav}>‹</Text>
          </Pressable>
          <View style={styles.dayMid}>
            <Text style={styles.dayLabel}>{formatLogDay(day)}</Text>
            {day !== todayIso() ? (
              <Pressable onPress={() => setDay(todayIso())} accessibilityRole="button">
                <Text style={styles.todayLink}>Today</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={() => setDay((d) => shiftIsoDate(d, 1))} hitSlop={8} accessibilityRole="button">
            <Text style={styles.dayNav}>›</Text>
          </Pressable>
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>Today</Text>
            <Text style={styles.panelMeta}>
              {progress.totals.calories} / {progress.goals.calories + progress.burnedCalories} kcal
            </Text>
          </View>
          <MacroBar
            label="Calories"
            value={progress.totals.calories}
            goal={progress.goals.calories + progress.burnedCalories}
            unit="kcal"
          />
          <MacroBar label="Protein" value={progress.totals.protein} goal={progress.goals.protein} unit="g" />
          <MacroBar label="Carbs" value={progress.totals.carbs} goal={progress.goals.carbs} unit="g" />
          <MacroBar label="Fat" value={progress.totals.fat} goal={progress.goals.fat} unit="g" />
          {progress.burnedCalories > 0 ? (
            <Text style={styles.burned}>Train burned ~{progress.burnedCalories} kcal</Text>
          ) : null}
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>Log</Text>
            <Text style={styles.panelMeta}>{log.data?.length ?? 0} entries</Text>
          </View>
          {(log.data ?? []).length === 0 ? (
            <Text style={styles.emptyBody}>Nothing logged yet.</Text>
          ) : (
            (log.data ?? []).map((entry, index) => (
              <View key={entry.id} style={[styles.row, index === 0 && styles.rowFirst]}>
                <Pressable
                  onPress={() => {
                    setEditing(entry);
                    setSheetOpen(true);
                  }}
                  style={styles.rowMain}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${entry.name}`}>
                  <Text style={styles.rowTitle}>{entry.name}</Text>
                  <Text style={styles.rowMeta}>
                    {entry.calories} kcal · P {entry.protein} · C {entry.carbs} · F {entry.fat}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void mutations.remove.mutateAsync(entry.id)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${entry.name}`}>
                  <Text style={styles.delete}>Delete</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        <Btn
          label="Add food"
          onPress={() => {
            setEditing(null);
            setHandoff(null);
            setSheetOpen(true);
          }}
        />
      </ScrollView>

      <FoodLogSheet
        visible={sheetOpen}
        initial={editing ?? handoff}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
          setHandoff(null);
        }}
        onSave={saveDraft}
      />
    </>
  );
}

function MacroBar({
  label,
  value,
  goal,
  unit,
}: {
  label: string;
  value: number;
  goal: number;
  unit: string;
}) {
  const pct = pctOfGoal(value, goal);
  return (
    <View style={styles.macroRow}>
      <View style={styles.macroHead}>
        <Text style={styles.macroLabel}>{label}</Text>
        <Text style={styles.macroValue}>
          {value} / {goal} {unit}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  contentDesktop: { maxWidth: 720, width: '100%', alignSelf: 'center' },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dayMid: { alignItems: 'center', gap: 4 },
  dayLabel: { color: colors.text, fontSize: 18, fontWeight: '800' },
  dayNav: { color: colors.accent, fontSize: 28, fontWeight: '700', paddingHorizontal: 8 },
  todayLink: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  panel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 10,
  },
  panelHead: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  panelMeta: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  macroRow: { gap: 6 },
  macroHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  macroLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  macroValue: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.bgHover,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: colors.accent,
    borderRadius: 999,
  },
  burned: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 10,
  },
  rowFirst: { borderTopWidth: 0 },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  rowMeta: { color: colors.textMuted, fontSize: 12 },
  delete: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  empty: {
    flex: 1,
    padding: space.lg,
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  emptyBody: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
});
