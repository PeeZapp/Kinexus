import type {
  NutritionActivity,
  NutritionBodyMetrics,
  NutritionGoals,
  NutritionSex,
} from '@kinexus/domain';
import {
  NUTRITION_WELLNESS_DISCLAIMER,
  estimateTdee,
} from '@kinexus/domain';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, Card } from '@/src/features/household/ui';
import { OptionTiles } from '@/src/features/household/option-tiles';
import { goalPresetsForMetrics, goalsMatch } from '@/src/features/meals/generate/presets';
import { NutritionSharePanel } from '@/src/features/nutrition/NutritionSharePanel';
import {
  useBodyMetrics,
  useBodyMetricsInput,
  useNutritionGoals,
  useNutritionPerson,
  useSaveBodyMetrics,
  useSaveGoals,
} from '@/src/features/nutrition/use-nutrition';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useUnits } from '@/src/lib/use-units';
import { useStepSave } from '@/src/features/onboarding/step-context';

const FALLBACK: NutritionGoals = { calories: 2000, protein: 120, carbs: 250, fat: 65 };

const SEX_OPTIONS: { id: NutritionSex; label: string }[] = [
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
  { id: 'other', label: 'Other' },
];

const ACTIVITY_OPTIONS: { id: NutritionActivity; label: string }[] = [
  { id: 'sedentary', label: 'Sedentary' },
  { id: 'light', label: 'Light' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'active', label: 'Active' },
  { id: 'very_active', label: 'Very active' },
];

function kgToDisplay(kg: number | null, unit: 'kg' | 'lb'): string {
  if (kg == null) return '';
  if (unit === 'lb') return String(Math.round(kg * 2.20462 * 10) / 10);
  return String(Math.round(kg * 10) / 10);
}

function displayToKg(text: string, unit: 'kg' | 'lb'): number | null {
  const n = Number(text.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return unit === 'lb' ? Math.round((n / 2.20462) * 100) / 100 : Math.round(n * 100) / 100;
}

function cmToDisplay(cm: number | null, imperial: boolean): string {
  if (cm == null) return '';
  if (imperial) return String(Math.round((cm / 2.54) * 10) / 10);
  return String(Math.round(cm * 10) / 10);
}

function displayToCm(text: string, imperial: boolean): number | null {
  const n = Number(text.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return imperial ? Math.round(n * 2.54 * 10) / 10 : Math.round(n * 10) / 10;
}

export function GoalsScreen() {
  const insets = useSafeAreaInsets();
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const { weightUnit, measurementSystem } = useUnits();
  const imperialHeight = measurementSystem === 'imperial';
  const person = useNutritionPerson();
  const goalsQuery = useNutritionGoals();
  const metricsQuery = useBodyMetrics();
  const metricsInput = useBodyMetricsInput();
  const save = useSaveGoals();
  const saveMetrics = useSaveBodyMetrics();

  const [draft, setDraft] = useState<NutritionGoals>(FALLBACK);
  const [preset, setPreset] = useState<string | null>('maintenance');
  const [weightText, setWeightText] = useState('');
  const [heightText, setHeightText] = useState('');
  const [sex, setSex] = useState<NutritionSex | null>(null);
  const [activity, setActivity] = useState<NutritionActivity>('moderate');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!goalsQuery.data) return;
    setDraft({
      calories: goalsQuery.data.calories,
      protein: goalsQuery.data.protein,
      carbs: goalsQuery.data.carbs,
      fat: goalsQuery.data.fat,
    });
    setPreset(goalsQuery.data.preset);
  }, [goalsQuery.data]);

  useEffect(() => {
    if (!metricsQuery.data) return;
    setWeightText(kgToDisplay(metricsQuery.data.weightKg, weightUnit));
    setHeightText(cmToDisplay(metricsQuery.data.heightCm, imperialHeight));
    setSex(metricsQuery.data.sex);
    setActivity(metricsQuery.data.activity);
  }, [imperialHeight, metricsQuery.data, weightUnit]);

  const presets = useMemo(() => goalPresetsForMetrics(metricsInput), [metricsInput]);
  const activePreset = presets.find((item) => goalsMatch(draft, item.goals));
  const tdee = metricsInput ? estimateTdee(metricsInput) : null;

  function draftMetrics(): NutritionBodyMetrics {
    return {
      weightKg: displayToKg(weightText, weightUnit),
      heightCm: displayToCm(heightText, imperialHeight),
      sex,
      activity,
    };
  }

  // In setup: Next/Back saves whatever was changed here.
  useStepSave(async () => {
    const saved = goalsQuery.data ?? FALLBACK;
    const goalsDirty =
      draft.calories !== saved.calories ||
      draft.protein !== saved.protein ||
      draft.carbs !== saved.carbs ||
      draft.fat !== saved.fat;
    const metrics = draftMetrics();
    const was = metricsQuery.data;
    const metricsDirty = was
      ? metrics.weightKg !== was.weightKg ||
        metrics.heightCm !== was.heightCm ||
        metrics.sex !== was.sex ||
        metrics.activity !== was.activity
      : metrics.weightKg != null || metrics.heightCm != null || metrics.sex != null;
    if (metricsDirty) await saveMetrics.mutateAsync(metrics);
    if (goalsDirty) await save.mutateAsync({ goals: draft, preset: activePreset?.id ?? preset ?? 'custom' });
  });

  async function onSaveGoals() {
    setError(null);
    setMessage(null);
    try {
      await save.mutateAsync({
        goals: draft,
        preset: activePreset?.id ?? preset ?? 'custom',
      });
      setMessage('Goals saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save goals');
    }
  }

  async function onSaveMetrics() {
    setError(null);
    setMessage(null);
    const metrics: NutritionBodyMetrics = {
      weightKg: displayToKg(weightText, weightUnit),
      heightCm: displayToCm(heightText, imperialHeight),
      sex,
      activity,
    };
    try {
      await saveMetrics.mutateAsync(metrics);
      setMessage('Metrics saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save metrics');
    }
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        desktop && styles.contentDesktop,
        { paddingBottom: insets.bottom + 32 },
      ]}>
      <Card style={styles.card}>
        <Text style={styles.title}>Daily goals</Text>
        <Text style={styles.meta}>
          {person ? `For ${person.name}` : 'Household default'}
          {tdee ? ` · guided ~${tdee} kcal TDEE` : ''}
        </Text>

        <OptionTiles
          label="Preset"
          rows={presets.map((item) => ({
            key: item.id,
            label: item.name,
            active: activePreset?.id === item.id,
            onPress: () => {
              setDraft(item.goals);
              setPreset(item.id);
            },
          }))}
        />

        <View style={styles.fields}>
          <GoalField
            label="Calories"
            unit="kcal"
            value={draft.calories}
            onChange={(calories) => setDraft((current) => ({ ...current, calories }))}
          />
          <GoalField
            label="Protein"
            unit="g"
            value={draft.protein}
            onChange={(protein) => setDraft((current) => ({ ...current, protein }))}
          />
          <GoalField
            label="Carbs"
            unit="g"
            value={draft.carbs}
            onChange={(carbs) => setDraft((current) => ({ ...current, carbs }))}
          />
          <GoalField
            label="Fat"
            unit="g"
            value={draft.fat}
            onChange={(fat) => setDraft((current) => ({ ...current, fat }))}
          />
        </View>

        <Btn label={save.isPending ? 'Saving…' : 'Save goals'} onPress={() => void onSaveGoals()} busy={save.isPending} />
      </Card>

      <Card style={styles.card}>
        <Text style={styles.title}>Body metrics</Text>
        <Text style={styles.meta}>{NUTRITION_WELLNESS_DISCLAIMER}</Text>

        <View style={styles.fields}>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Weight ({weightUnit})</Text>
            <TextInput
              value={weightText}
              onChangeText={setWeightText}
              keyboardType="decimal-pad"
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Height ({imperialHeight ? 'in' : 'cm'})</Text>
            <TextInput
              value={heightText}
              onChangeText={setHeightText}
              keyboardType="decimal-pad"
              style={styles.input}
            />
          </View>
        </View>

        <OptionTiles
          label="Sex"
          rows={SEX_OPTIONS.map((item) => ({
            key: item.id,
            label: item.label,
            active: sex === item.id,
            onPress: () => setSex(item.id),
          }))}
        />

        <OptionTiles
          label="Activity"
          rows={ACTIVITY_OPTIONS.map((item) => ({
            key: item.id,
            label: item.label,
            active: activity === item.id,
            onPress: () => setActivity(item.id),
          }))}
        />

        <Btn
          label={saveMetrics.isPending ? 'Saving…' : 'Save metrics'}
          onPress={() => void onSaveMetrics()}
          busy={saveMetrics.isPending}
        />
      </Card>

      <Card style={styles.card}>
        <NutritionSharePanel />
      </Card>

      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}

function GoalField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>
        {label} ({unit})
      </Text>
      <TextInput
        value={String(value)}
        onChangeText={(text) => onChange(Number(text.replace(/[^\d]/g, '')) || 0)}
        keyboardType="number-pad"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  contentDesktop: { maxWidth: 720, width: '100%', alignSelf: 'center' },
  card: { gap: space.md },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  meta: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  fields: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  field: {
    flexGrow: 1,
    flexBasis: '46%',
    gap: 6,
  },
  fieldLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  input: {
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
  ok: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});
