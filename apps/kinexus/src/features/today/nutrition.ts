import { dayMacroProgress, type DayMacroProgress, type NutritionGoals } from '@kinexus/domain';

import { listFoodLogEntries, loadNutritionGoals } from '@/src/features/nutrition/api';
import { supabase } from '@/src/lib/supabase';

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
  const [entries, goals] = await Promise.all([
    listFoodLogEntries({
      householdId: input.householdId,
      personId: input.personId,
      loggedOn: input.date,
    }),
    loadNutritionGoals({ householdId: input.householdId, personId: input.personId }),
  ]);

  let burnedCalories = 0;
  if (supabase) {
    const start = `${input.date}T00:00:00.000Z`;
    const end = `${input.date}T23:59:59.999Z`;
    const { data } = await supabase
      .from('workout_sessions')
      .select('calories_burned')
      .eq('household_id', input.householdId)
      .eq('user_id', input.userId)
      .gte('started_at', start)
      .lte('started_at', end);
    burnedCalories = (data ?? []).reduce((sum, row) => sum + (row.calories_burned ?? 0), 0);
  }

  const progress = dayMacroProgress({
    entries,
    goals: goals ?? FALLBACK_GOALS,
    burnedCalories,
  });
  return { ...progress, entryCount: entries.length };
}
