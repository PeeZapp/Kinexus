import type { NutritionGoals } from '../meals/types';
import { clampMacro } from './totals';

export type NutritionSex = 'male' | 'female' | 'other';

export type NutritionActivity =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export type BodyMetricsInput = {
  weightKg: number | null;
  heightCm: number | null;
  sex: NutritionSex | null;
  activity: NutritionActivity;
  ageYears: number | null;
};

export type EnergyBalance = {
  consumed: number;
  trainBurned: number;
  stepsBurned: number;
  totalBurned: number;
  net: number;
  goal: number;
  /** Positive = under goal (deficit vs goal net); negative = over. */
  vsGoal: number;
};

export type DayEnergySnapshot = {
  loggedOn: string;
  consumed: number;
  trainBurned: number;
  steps: number;
  stepsBurned: number;
  totalBurned: number;
  net: number;
  goal: number;
  vsGoal: number;
};

export type WeekEnergyRollup = {
  days: DayEnergySnapshot[];
  averages: {
    consumed: number;
    totalBurned: number;
    steps: number;
    net: number;
    vsGoal: number;
  };
};

export const NUTRITION_WELLNESS_DISCLAIMER =
  'Estimates for general wellness only — not medical advice.';

const DEFAULT_BODY_KG = 70;

const ACTIVITY_FACTOR: Record<NutritionActivity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const FALLBACK_PRESETS: { id: string; name: string; goals: NutritionGoals }[] = [
  { id: 'maintenance', name: 'Maintenance', goals: { calories: 2000, protein: 120, carbs: 250, fat: 65 } },
  { id: 'weight_loss', name: 'Weight loss', goals: { calories: 1600, protein: 140, carbs: 140, fat: 50 } },
  { id: 'muscle_gain', name: 'Muscle gain', goals: { calories: 2800, protein: 200, carbs: 320, fat: 80 } },
  { id: 'keto', name: 'Keto', goals: { calories: 1800, protein: 130, carbs: 25, fat: 145 } },
];

export function ageYearsFromBirthday(birthday: string | null | undefined, now = new Date()): number | null {
  if (!birthday) return null;
  const [y, m, d] = birthday.split('-').map(Number);
  if (!y || !m || !d) return null;
  let age = now.getFullYear() - y;
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (month < m || (month === m && day < d)) age -= 1;
  if (age < 13 || age > 120) return null;
  return age;
}

/** Mifflin–St Jeor BMR when weight, height, age, and sex are present. */
export function estimateBmr(input: BodyMetricsInput): number | null {
  const { weightKg, heightCm, sex, ageYears } = input;
  if (weightKg == null || heightCm == null || ageYears == null || sex == null) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  if (sex === 'male') return Math.round(base + 5);
  if (sex === 'female') return Math.round(base - 161);
  return Math.round(base - 78);
}

export function estimateTdee(input: BodyMetricsInput): number | null {
  const bmr = estimateBmr(input);
  if (bmr == null) return null;
  return Math.round(bmr * ACTIVITY_FACTOR[input.activity]);
}

export function resolveBodyKg(weightKg: number | null | undefined): number {
  if (weightKg == null || !Number.isFinite(weightKg) || weightKg <= 0) return DEFAULT_BODY_KG;
  return weightKg;
}

/** Rough walking estimate: ~0.04 kcal/step at 70 kg, scaled by body mass. */
export function estimateStepsBurn(steps: number, weightKg?: number | null): number {
  const safeSteps = Math.max(0, Math.min(200000, Math.round(Number(steps) || 0)));
  const kg = resolveBodyKg(weightKg);
  const kcal = safeSteps * 0.04 * (kg / DEFAULT_BODY_KG);
  return clampMacro(Math.round(kcal));
}

export function energyBalance(input: {
  consumed: number;
  trainBurned?: number;
  stepsBurned?: number;
  goal: number;
}): EnergyBalance {
  const consumed = clampMacro(input.consumed);
  const trainBurned = clampMacro(input.trainBurned ?? 0);
  const stepsBurned = clampMacro(input.stepsBurned ?? 0);
  const totalBurned = clampMacro(trainBurned + stepsBurned);
  const net = consumed - totalBurned;
  const goal = Math.max(1, clampMacro(input.goal));
  return {
    consumed,
    trainBurned,
    stepsBurned,
    totalBurned,
    net,
    goal,
    vsGoal: goal - net,
  };
}

function scaleGoals(template: NutritionGoals, calories: number): NutritionGoals {
  const target = Math.max(1200, Math.round(calories / 10) * 10);
  const ratio = target / Math.max(1, template.calories);
  return {
    calories: target,
    protein: Math.max(0, Math.round(template.protein * ratio)),
    carbs: Math.max(0, Math.round(template.carbs * ratio)),
    fat: Math.max(0, Math.round(template.fat * ratio)),
  };
}

/** Fixed presets, or TDEE-guided when metrics support a BMR estimate. */
export function guidedGoalPresets(input: BodyMetricsInput): {
  id: string;
  name: string;
  goals: NutritionGoals;
  guided: boolean;
  tdee: number | null;
}[] {
  const tdee = estimateTdee(input);
  if (tdee == null) {
    return FALLBACK_PRESETS.map((preset) => ({ ...preset, guided: false, tdee: null }));
  }
  const maintenance = scaleGoals(FALLBACK_PRESETS[0]!.goals, tdee);
  const loss = scaleGoals(FALLBACK_PRESETS[1]!.goals, tdee - 500);
  const gain = scaleGoals(FALLBACK_PRESETS[2]!.goals, tdee + 300);
  const keto = scaleGoals(FALLBACK_PRESETS[3]!.goals, Math.max(1400, tdee - 200));
  return [
    { id: 'maintenance', name: 'Maintenance', goals: maintenance, guided: true, tdee },
    { id: 'weight_loss', name: 'Weight loss', goals: loss, guided: true, tdee },
    { id: 'muscle_gain', name: 'Muscle gain', goals: gain, guided: true, tdee },
    { id: 'keto', name: 'Keto', goals: keto, guided: true, tdee },
  ];
}

export function weekEnergyRollup(days: readonly DayEnergySnapshot[]): WeekEnergyRollup {
  const list = [...days];
  const n = Math.max(1, list.length);
  const sum = list.reduce(
    (acc, day) => ({
      consumed: acc.consumed + day.consumed,
      totalBurned: acc.totalBurned + day.totalBurned,
      steps: acc.steps + day.steps,
      net: acc.net + day.net,
      vsGoal: acc.vsGoal + day.vsGoal,
    }),
    { consumed: 0, totalBurned: 0, steps: 0, net: 0, vsGoal: 0 },
  );
  return {
    days: list,
    averages: {
      consumed: Math.round(sum.consumed / n),
      totalBurned: Math.round(sum.totalBurned / n),
      steps: Math.round(sum.steps / n),
      net: Math.round(sum.net / n),
      vsGoal: Math.round(sum.vsGoal / n),
    },
  };
}

export function buildDayEnergySnapshot(input: {
  loggedOn: string;
  consumed: number;
  trainBurned: number;
  steps: number;
  weightKg?: number | null;
  goal: number;
}): DayEnergySnapshot {
  const stepsBurned = estimateStepsBurn(input.steps, input.weightKg);
  const balance = energyBalance({
    consumed: input.consumed,
    trainBurned: input.trainBurned,
    stepsBurned,
    goal: input.goal,
  });
  return {
    loggedOn: input.loggedOn,
    consumed: balance.consumed,
    trainBurned: balance.trainBurned,
    steps: Math.max(0, Math.round(Number(input.steps) || 0)),
    stepsBurned: balance.stepsBurned,
    totalBurned: balance.totalBurned,
    net: balance.net,
    goal: balance.goal,
    vsGoal: balance.vsGoal,
  };
}
