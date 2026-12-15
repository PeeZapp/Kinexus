import { dayMacroProgress, type DayMacroProgress, type NutritionGoals } from '@kinexus/domain';

import { listFoodLogEntries, loadDayCaloriesBurned, loadNutritionGoals } from '@/src/features/nutrition/api';

const FALLBACK_GOALS: NutritionGoals = { calories: 2000, protein: 120, carbs: 250, fat: 65 };

export type DayNutritionSummary = DayMacroProgress & {
  entryCount: number;
};

export async function loadDayNutrition(input: {
  householdId: string;
  personId: string;
  userId: string;
  date: string;
}): Promise<DayNutritionSummary> {
  const [entries, goals, burnedCalories] = await Promise.all([
    listFoodLogEntries({
      householdId: input.householdId,
      personId: input.personId,
      loggedOn: input.date,
    }),
    loadNutritionGoals({ householdId: input.householdId, personId: input.personId }),
    loadDayCaloriesBurned({
      householdId: input.householdId,
      userId: input.userId,
      loggedOn: input.date,
    }),
  ]);

  const progress = dayMacroProgress({
    entries,
    goals: goals ?? FALLBACK_GOALS,
    burnedCalories,
  });
  return { ...progress, entryCount: entries.length };
}
