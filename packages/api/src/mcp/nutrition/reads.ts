import type { McpCaller } from '../context.js';
import { resolveNutritionCaller, todayIso } from './shared.js';

export async function getNutritionGoals(caller: McpCaller) {
  const { householdId, personId } = await resolveNutritionCaller(caller.client, caller.userId);
  await caller.client.rpc('ensure_household_nutrition_goals', { p_household_id: householdId });

  const { data: personRow, error: personError } = await caller.client
    .from('nutrition_goals')
    .select('calories, protein, carbs, fat, preset, person_id')
    .eq('household_id', householdId)
    .eq('person_id', personId)
    .maybeSingle();
  if (personError) throw new Error(personError.message);
  if (personRow) {
    return {
      scope: 'person' as const,
      calories: personRow.calories,
      protein: personRow.protein,
      carbs: personRow.carbs,
      fat: personRow.fat,
      preset: personRow.preset,
    };
  }

  const { data, error } = await caller.client
    .from('nutrition_goals')
    .select('calories, protein, carbs, fat, preset')
    .eq('household_id', householdId)
    .is('person_id', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Nutrition goals not found');
  return {
    scope: 'household' as const,
    calories: data.calories,
    protein: data.protein,
    carbs: data.carbs,
    fat: data.fat,
    preset: data.preset,
  };
}

export async function getFoodLog(caller: McpCaller, input: { date?: string }) {
  const { householdId, personId } = await resolveNutritionCaller(caller.client, caller.userId);
  const loggedOn = input.date?.trim() || todayIso();
  const { data, error } = await caller.client
    .from('food_log_entries')
    .select('id, name, calories, protein, carbs, fat, source, note, slot_key, logged_on, created_at')
    .eq('household_id', householdId)
    .eq('person_id', personId)
    .eq('logged_on', loggedOn)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  const entries = data ?? [];
  const totals = entries.reduce(
    (acc, row) => ({
      calories: acc.calories + (row.calories ?? 0),
      protein: acc.protein + (row.protein ?? 0),
      carbs: acc.carbs + (row.carbs ?? 0),
      fat: acc.fat + (row.fat ?? 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return {
    date: loggedOn,
    totals,
    entries: entries.map((row) => ({
      id: row.id,
      name: row.name,
      calories: row.calories,
      protein: row.protein,
      carbs: row.carbs,
      fat: row.fat,
      source: row.source,
      note: row.note,
      slotKey: row.slot_key ?? null,
      loggedOn: row.logged_on,
      createdAt: row.created_at,
    })),
  };
}
