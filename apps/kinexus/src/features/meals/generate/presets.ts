import type { BodyMetricsInput, NutritionGoals } from '@kinexus/domain';
import { guidedGoalPresets } from '@kinexus/domain';

export const GOAL_PRESETS: { id: string; name: string; goals: NutritionGoals }[] = [
  { id: 'maintenance', name: 'Maintenance', goals: { calories: 2000, protein: 120, carbs: 250, fat: 65 } },
  { id: 'weight_loss', name: 'Weight loss', goals: { calories: 1600, protein: 140, carbs: 140, fat: 50 } },
  { id: 'muscle_gain', name: 'Muscle gain', goals: { calories: 2800, protein: 200, carbs: 320, fat: 80 } },
  { id: 'keto', name: 'Keto', goals: { calories: 1800, protein: 130, carbs: 25, fat: 145 } },
];

export function goalsMatch(a: NutritionGoals, b: NutritionGoals) {
  return a.calories === b.calories && a.protein === b.protein && a.carbs === b.carbs && a.fat === b.fat;
}

/** Presets guided by body metrics when available; otherwise fixed catalog. */
export function goalPresetsForMetrics(metrics?: BodyMetricsInput | null) {
  if (!metrics) {
    return GOAL_PRESETS.map((preset) => ({ ...preset, guided: false as const, tdee: null as number | null }));
  }
  return guidedGoalPresets(metrics);
}
