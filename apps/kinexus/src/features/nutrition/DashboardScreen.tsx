import { pctOfGoal } from '@kinexus/domain';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { Btn } from '@/src/features/household/ui';
import { FinancesChrome, MoneyBar, StatCard } from '@/src/features/finances/FinancesShared';
import { formatLogDay, shiftIsoDate, todayIso } from '@/src/features/nutrition/dates';
import {
  useDayProgress,
  useNutritionPerson,
  useSaveSteps,
  useWeekProgress,
  useWellbeingWeek,
} from '@/src/features/nutrition/use-nutrition';
import { formatSleepHours, moodFace } from '@/src/features/nutrition/WellbeingScreen';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';

type RangeMode = 'daily' | 'weekly';

export function DashboardScreen() {
  const router = useRouter();
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const [day, setDay] = useState(todayIso);
  const [range, setRange] = useState<RangeMode>('daily');
  const { progress, energy, steps } = useDayProgress(day);
  const week = useWeekProgress(day);
  const saveSteps = useSaveSteps(day);
  const wellbeing = useWellbeingWeek(day);
  const daySleep = wellbeing.sleepByDay[day];
  const dayMood = wellbeing.moodByDay[day];
  const [stepsDraft, setStepsDraft] = useState('');
  const [stepsMessage, setStepsMessage] = useState<string | null>(null);

  useEffect(() => {
    setStepsDraft(String(steps.data ?? 0));
    setStepsMessage(null);
  }, [day, steps.data]);

  if (!person) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Link your profile to a household person</Text>
        <Text style={styles.emptyBody}>Nutrition is private to you. Connect yourself under Household → People.</Text>
      </View>
    );
  }

  const vsGoal = energy.vsGoal;
  const inDeficit = vsGoal >= 0;
  const heroLabel = inDeficit ? 'Under goal' : 'Over goal';
  const heroValue = `${Math.abs(Math.round(vsGoal))} kcal`;
  const consumedPct = progress.goals.calories > 0 ? energy.net / progress.goals.calories : 0;

  async function onSaveSteps() {
    setStepsMessage(null);
    try {
      await saveSteps.mutateAsync(Number(stepsDraft.replace(/[^\d]/g, '')) || 0);
      setStepsMessage('Saved');
    } catch (err) {
      setStepsMessage(err instanceof Error ? err.message : 'Could not save steps');
    }
  }

  return (
    <FinancesChrome desktop={desktop} kicker={activeHousehold?.name ?? 'Family'} title="Nutrition">
      <View style={styles.modeRow}>
        <ModeChip label="Daily" active={range === 'daily'} onPress={() => setRange('daily')} />
        <ModeChip label="Weekly" active={range === 'weekly'} onPress={() => setRange('weekly')} />
      </View>

      <View style={styles.dayRow}>
        <Pressable onPress={() => setDay((d) => shiftIsoDate(d, -1))} hitSlop={8} accessibilityRole="button">
          <Text style={styles.dayNav}>‹</Text>
        </Pressable>
        <View style={styles.dayMid}>
          <Text style={styles.dayLabel}>
            {range === 'daily' ? formatLogDay(day) : `${formatLogDay(week.from)} – ${formatLogDay(day)}`}
          </Text>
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

      {range === 'daily' ? (
        <>
          <View style={[styles.hero, !inDeficit && styles.heroOver]}>
            <Text style={styles.heroKicker}>{heroLabel}</Text>
            <Text style={styles.heroValue}>{heroValue}</Text>
            <Text style={styles.heroMeta}>
              Net {Math.round(energy.net)} · goal {energy.goal} kcal
            </Text>
            <MoneyBar progress={consumedPct} over={!inDeficit} />
          </View>

          <View style={styles.stats}>
            <StatCard label="Consumed" value={`${energy.consumed}`} hint="kcal" />
            <StatCard
              label="Burned"
              value={`${energy.totalBurned}`}
              hint={`Train ${energy.trainBurned} · Steps ${energy.stepsBurned}`}
            />
            <StatCard label="Remaining" value={`${Math.max(0, energy.vsGoal)}`} hint="vs net goal" />
          </View>

          <View style={styles.panel}>
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle}>Macros</Text>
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
              <Text style={styles.panelMeta}>Train burned ~{progress.burnedCalories} kcal</Text>
            ) : null}
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Steps</Text>
            <View style={styles.stepsRow}>
              <TextInput
                value={stepsDraft}
                onChangeText={setStepsDraft}
                keyboardType="number-pad"
                style={styles.stepsInput}
                accessibilityLabel="Daily steps"
              />
              <Btn
                label={saveSteps.isPending ? '…' : 'Save'}
                onPress={() => void onSaveSteps()}
                busy={saveSteps.isPending}
              />
            </View>
            {energy.stepsBurned > 0 ? (
              <Text style={styles.panelMeta}>~{energy.stepsBurned} kcal from steps</Text>
            ) : null}
            {stepsMessage ? (
              <Text style={stepsMessage === 'Saved' ? styles.ok : styles.error}>{stepsMessage}</Text>
            ) : null}
          </View>

          <Pressable
            onPress={() => router.push('/nutrition/wellbeing' as Href)}
            style={({ pressed }) => [styles.panel, pressed && styles.pressed]}
            accessibilityRole="link"
            accessibilityLabel="Open wellbeing">
            <Text style={styles.panelTitle}>Wellbeing</Text>
            <View style={styles.wellRow}>
              <View style={styles.wellCell}>
                <Text style={styles.wellValue}>
                  {daySleep ? formatSleepHours(daySleep.hours) : '–'}
                </Text>
                <Text style={styles.panelMeta}>Sleep</Text>
              </View>
              <View style={styles.wellCell}>
                <Text style={styles.wellValue}>{dayMood ? moodFace(dayMood.score) : '–'}</Text>
                <Text style={styles.panelMeta}>Mood</Text>
              </View>
            </View>
          </Pressable>
        </>
      ) : (
        <>
          <View style={styles.stats}>
            <StatCard label="Avg eaten" value={`${week.rollup.averages.consumed}`} hint="kcal / day" />
            <StatCard label="Avg burned" value={`${week.rollup.averages.totalBurned}`} hint="kcal / day" />
            <StatCard label="Avg steps" value={`${week.rollup.averages.steps}`} />
            <StatCard
              label="Avg vs goal"
              value={`${Math.abs(week.rollup.averages.vsGoal)}`}
              hint={week.rollup.averages.vsGoal >= 0 ? 'under' : 'over'}
            />
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>This week</Text>
            {week.rollup.days.map((item) => {
              const under = item.vsGoal >= 0;
              const fill = item.goal > 0 ? Math.min(1.4, item.net / item.goal) : 0;
              return (
                <Pressable
                  key={item.loggedOn}
                  onPress={() => {
                    setDay(item.loggedOn);
                    setRange('daily');
                  }}
                  style={styles.weekRow}
                  accessibilityRole="link"
                  accessibilityLabel={`${formatLogDay(item.loggedOn)}, net ${item.net} kcal`}>
                  <Text style={styles.weekDay}>{formatLogDay(item.loggedOn).slice(0, 3)}</Text>
                  <View style={styles.weekBars}>
                    <MoneyBar progress={fill} over={!under} />
                    <Text style={styles.weekMeta}>
                      {item.consumed} in · {item.totalBurned} out · net {item.net}
                    </Text>
                  </View>
                  <Text style={[styles.weekDelta, under ? styles.ok : styles.error]}>
                    {under ? '−' : '+'}
                    {Math.abs(Math.round(item.vsGoal))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      <View style={styles.links}>
        <Btn label="Open log" onPress={() => router.push('/nutrition/log' as Href)} />
        <Btn label="Goals & metrics" onPress={() => router.push('/nutrition/goals' as Href)} />
      </View>
    </FinancesChrome>
  );
}

function ModeChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{label}</Text>
    </Pressable>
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
        <View style={[styles.fill, { width: `${pct}%` }, value > goal && styles.fillOver]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    padding: space.lg,
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  emptyBody: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  modeRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  chipLabelActive: { color: colors.accent },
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
  hero: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    padding: space.lg,
    gap: 8,
  },
  heroOver: {
    borderColor: colors.danger,
  },
  heroKicker: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  heroValue: { color: colors.text, fontSize: 36, fontWeight: '800' },
  heroMeta: { color: colors.textDim, fontSize: 13, fontWeight: '600', marginBottom: 4 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  fillOver: { backgroundColor: colors.danger },
  stepsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepsInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '700',
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  weekDay: { width: 36, color: colors.text, fontSize: 13, fontWeight: '700' },
  weekBars: { flex: 1, gap: 4 },
  weekMeta: { color: colors.textDim, fontSize: 11, fontWeight: '600' },
  weekDelta: { width: 52, textAlign: 'right', fontSize: 13, fontWeight: '800' },
  links: { gap: 8 },
  pressed: { opacity: 0.8 },
  wellRow: { flexDirection: 'row', gap: 12 },
  wellCell: { flex: 1, gap: 2 },
  wellValue: { color: colors.text, fontSize: 22, fontWeight: '800' },
  ok: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});
