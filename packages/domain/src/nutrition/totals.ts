import type { NutritionGoals } from '../meals/types';
import type { DayMacroProgress, DayMacroTotals, FoodLogDraft, FoodLogEntry } from './types';

export function emptyMacros(): DayMacroTotals {
  return { calories: 0, protein: 0, carbs: 0, fat: 0 };
}

export function clampMacro(value: number, min = 0, max = 20000): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeMacros(input: {
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
}): DayMacroTotals {
  return {
    calories: clampMacro(Number(input.calories ?? 0)),
    protein: clampMacro(Number(input.protein ?? 0)),
    carbs: clampMacro(Number(input.carbs ?? 0)),
    fat: clampMacro(Number(input.fat ?? 0)),
  };
}

export function sumFoodLogMacros(
  entries: readonly Pick<FoodLogEntry, 'calories' | 'protein' | 'carbs' | 'fat'>[],
): DayMacroTotals {
  return entries.reduce<DayMacroTotals>(
    (acc, entry) => ({
      calories: acc.calories + clampMacro(entry.calories),
      protein: acc.protein + clampMacro(entry.protein),
      carbs: acc.carbs + clampMacro(entry.carbs),
      fat: acc.fat + clampMacro(entry.fat),
    }),
    emptyMacros(),
  );
}

export function remainingToGoal(totals: DayMacroTotals, goals: NutritionGoals): DayMacroTotals {
  return {
    calories: Math.max(0, goals.calories - totals.calories),
    protein: Math.max(0, goals.protein - totals.protein),
    carbs: Math.max(0, goals.carbs - totals.carbs),
    fat: Math.max(0, goals.fat - totals.fat),
  };
}

export function dayMacroProgress(input: {
  entries: readonly Pick<FoodLogEntry, 'calories' | 'protein' | 'carbs' | 'fat'>[];
  goals: NutritionGoals;
  burnedCalories?: number;
}): DayMacroProgress {
  const totals = sumFoodLogMacros(input.entries);
  const burnedCalories = clampMacro(Number(input.burnedCalories ?? 0));
  const remaining = remainingToGoal(totals, input.goals);
  // Train burn expands the calorie budget (eat-back), matching energyBalance vsGoal.
  remaining.calories = Math.max(0, input.goals.calories + burnedCalories - totals.calories);
  return {
    totals,
    goals: input.goals,
    remaining,
    burnedCalories,
  };
}

export function draftFromMacros(
  source: FoodLogDraft['source'],
  input: {
    name: string;
    calories?: number | null;
    protein?: number | null;
    carbs?: number | null;
    fat?: number | null;
    slotKey?: string | null;
    note?: string | null;
    recipeId?: string | null;
  },
): FoodLogDraft {
  const macros = normalizeMacros(input);
  return {
    name: input.name.trim() || 'Meal',
    ...macros,
    slotKey: input.slotKey ?? null,
    note: input.note?.trim() || null,
    recipeId: input.recipeId ?? null,
    source,
  };
}

export function pctOfGoal(value: number, goal: number): number {
  if (!Number.isFinite(goal) || goal <= 0) return 0;
  return Math.min(100, Math.round((value / goal) * 100));
}
