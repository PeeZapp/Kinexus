import type {
  FoodLogDraft,
  FoodLogEntry,
  FoodLogSource,
  NutritionActivity,
  NutritionBodyMetrics,
  NutritionDailyMood,
  NutritionDailySleep,
  NutritionGoals,
  NutritionSex,
  NutritionSharePrefs,
} from '@kinexus/domain';
import { normalizeMacros } from '@kinexus/domain';

import { localDayBounds, localDayKey } from '@/src/features/nutrition/dates';
import { supabase } from '@/src/lib/supabase';

const SHARE_COLUMNS =
  'share_food_log, share_goals, share_steps, share_weight, share_height, share_sleep, share_mood' as const;

const DEFAULT_SHARE: NutritionSharePrefs = {
  shareFoodLog: false,
  shareGoals: false,
  shareSteps: false,
  shareWeight: false,
  shareHeight: false,
  shareSleep: false,
  shareMood: false,
};

const DEFAULT_METRICS: NutritionBodyMetrics = {
  weightKg: null,
  heightCm: null,
  sex: null,
  activity: 'moderate',
};

type FoodLogRow = {
  id: string;
  household_id: string;
  person_id: string;
  logged_on: string;
  slot_key: string | null;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  source: FoodLogSource;
  recipe_id: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type GoalsRow = {
  id: string;
  household_id: string;
  person_id: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  preset: string | null;
};

export function foodLogFromRow(row: FoodLogRow): FoodLogEntry {
  return {
    id: row.id,
    householdId: row.household_id,
    personId: row.person_id,
    loggedOn: row.logged_on,
    slotKey: row.slot_key,
    name: row.name,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    source: row.source,
    recipeId: row.recipe_id,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function goalsFromRow(row: GoalsRow): NutritionGoals & { preset: string | null; personId: string | null; id: string } {
  return {
    id: row.id,
    personId: row.person_id,
    preset: row.preset,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
  };
}

export async function listFoodLogEntries(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
}): Promise<FoodLogEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('food_log_entries')
    .select('*')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .eq('logged_on', input.loggedOn)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => foodLogFromRow(row as FoodLogRow));
}

/** Distinct recent foods for catalog picker (newest first). */
export async function listRecentFoodLogFoods(input: {
  householdId: string;
  personId: string;
  limit?: number;
}): Promise<Pick<FoodLogEntry, 'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'source'>[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('food_log_entries')
    .select('name, calories, protein, carbs, fat, source, created_at')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .order('created_at', { ascending: false })
    .limit(80);
  if (error) throw error;
  const seen = new Set<string>();
  const out: Pick<FoodLogEntry, 'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'source'>[] = [];
  for (const row of data ?? []) {
    const key = String(row.name ?? '')
      .trim()
      .toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: String(row.name),
      calories: Number(row.calories) || 0,
      protein: Number(row.protein) || 0,
      carbs: Number(row.carbs) || 0,
      fat: Number(row.fat) || 0,
      source: row.source as FoodLogSource,
    });
    if (out.length >= (input.limit ?? 12)) break;
  }
  return out;
}

export async function createFoodLogEntry(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
  draft: FoodLogDraft;
}): Promise<FoodLogEntry> {
  if (!supabase) throw new Error('Supabase is not configured');
  const macros = normalizeMacros(input.draft);
  const { data, error } = await supabase
    .from('food_log_entries')
    .insert({
      household_id: input.householdId,
      person_id: input.personId,
      logged_on: input.loggedOn,
      slot_key: input.draft.slotKey ?? null,
      name: input.draft.name.trim(),
      calories: macros.calories,
      protein: macros.protein,
      carbs: macros.carbs,
      fat: macros.fat,
      source: input.draft.source,
      recipe_id: input.draft.recipeId ?? null,
      note: input.draft.note ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return foodLogFromRow(data as FoodLogRow);
}

export async function updateFoodLogEntry(input: {
  id: string;
  draft: Partial<FoodLogDraft> & { name?: string };
}): Promise<FoodLogEntry> {
  if (!supabase) throw new Error('Supabase is not configured');
  const patch: Record<string, unknown> = {};
  if (input.draft.name !== undefined) patch.name = input.draft.name.trim();
  if (input.draft.slotKey !== undefined) patch.slot_key = input.draft.slotKey;
  if (input.draft.note !== undefined) patch.note = input.draft.note;
  if (input.draft.recipeId !== undefined) patch.recipe_id = input.draft.recipeId;
  if (input.draft.source !== undefined) patch.source = input.draft.source;
  if (
    input.draft.calories !== undefined ||
    input.draft.protein !== undefined ||
    input.draft.carbs !== undefined ||
    input.draft.fat !== undefined
  ) {
    const macros = normalizeMacros({
      calories: input.draft.calories,
      protein: input.draft.protein,
      carbs: input.draft.carbs,
      fat: input.draft.fat,
    });
    if (input.draft.calories !== undefined) patch.calories = macros.calories;
    if (input.draft.protein !== undefined) patch.protein = macros.protein;
    if (input.draft.carbs !== undefined) patch.carbs = macros.carbs;
    if (input.draft.fat !== undefined) patch.fat = macros.fat;
  }
  const { data, error } = await supabase
    .from('food_log_entries')
    .update(patch)
    .eq('id', input.id)
    .select('*')
    .single();
  if (error) throw error;
  return foodLogFromRow(data as FoodLogRow);
}

export async function deleteFoodLogEntry(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.from('food_log_entries').delete().eq('id', id);
  if (error) throw error;
}

export async function loadNutritionGoals(input: {
  householdId: string;
  personId: string | null;
}): Promise<(NutritionGoals & { preset: string | null; personId: string | null; id: string }) | null> {
  if (!supabase) return null;
  await supabase.rpc('ensure_household_nutrition_goals', { p_household_id: input.householdId });

  if (input.personId) {
    const { data: personRow, error: personError } = await supabase
      .from('nutrition_goals')
      .select('*')
      .eq('household_id', input.householdId)
      .eq('person_id', input.personId)
      .maybeSingle();
    if (personError) throw personError;
    if (personRow) return goalsFromRow(personRow as GoalsRow);
  }

  const { data, error } = await supabase
    .from('nutrition_goals')
    .select('*')
    .eq('household_id', input.householdId)
    .is('person_id', null)
    .maybeSingle();
  if (error) throw error;
  return data ? goalsFromRow(data as GoalsRow) : null;
}

export async function saveNutritionGoals(input: {
  householdId: string;
  personId: string | null;
  goals: NutritionGoals;
  preset: string | null;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured');
  const macros = normalizeMacros(input.goals);
  if (input.personId) {
    const { data: existing } = await supabase
      .from('nutrition_goals')
      .select('id')
      .eq('household_id', input.householdId)
      .eq('person_id', input.personId)
      .maybeSingle();
    if (existing?.id) {
      const { error } = await supabase
        .from('nutrition_goals')
        .update({
          calories: macros.calories,
          protein: macros.protein,
          carbs: macros.carbs,
          fat: macros.fat,
          preset: input.preset,
        })
        .eq('id', existing.id);
      if (error) throw error;
      return;
    }
    const { error } = await supabase.from('nutrition_goals').insert({
      household_id: input.householdId,
      person_id: input.personId,
      calories: Math.max(1, macros.calories),
      protein: macros.protein,
      carbs: macros.carbs,
      fat: macros.fat,
      preset: input.preset,
    });
    if (error) throw error;
    return;
  }

  const { data: householdRow } = await supabase
    .from('nutrition_goals')
    .select('id')
    .eq('household_id', input.householdId)
    .is('person_id', null)
    .maybeSingle();
  if (householdRow?.id) {
    const { error } = await supabase
      .from('nutrition_goals')
      .update({
        calories: Math.max(1, macros.calories),
        protein: macros.protein,
        carbs: macros.carbs,
        fat: macros.fat,
        preset: input.preset,
      })
      .eq('id', householdRow.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('nutrition_goals').insert({
    household_id: input.householdId,
    person_id: null,
    calories: Math.max(1, macros.calories),
    protein: macros.protein,
    carbs: macros.carbs,
    fat: macros.fat,
    preset: input.preset,
  });
  if (error) throw error;
}

export async function loadDayCaloriesBurned(input: {
  householdId: string;
  userId: string;
  loggedOn: string;
}): Promise<number> {
  if (!supabase) return 0;
  const { start, end } = localDayBounds(input.loggedOn);
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('calories_burned')
    .eq('household_id', input.householdId)
    .eq('user_id', input.userId)
    .not('finished_at', 'is', null)
    .gte('started_at', start)
    .lte('started_at', end);
  if (error) throw error;
  return (data ?? []).reduce((sum, row) => sum + (row.calories_burned ?? 0), 0);
}

export async function loadCaloriesBurnedRange(input: {
  householdId: string;
  userId: string;
  from: string;
  to: string;
}): Promise<Record<string, number>> {
  if (!supabase) return {};
  const { start } = localDayBounds(input.from);
  const { end } = localDayBounds(input.to);
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('calories_burned, started_at')
    .eq('household_id', input.householdId)
    .eq('user_id', input.userId)
    .not('finished_at', 'is', null)
    .gte('started_at', start)
    .lte('started_at', end);
  if (error) throw error;
  const byDay: Record<string, number> = {};
  for (const row of data ?? []) {
    const started = typeof row.started_at === 'string' ? localDayKey(row.started_at) : '';
    if (!started) continue;
    byDay[started] = (byDay[started] ?? 0) + (row.calories_burned ?? 0);
  }
  return byDay;
}

export async function listFoodLogEntriesRange(input: {
  householdId: string;
  personId: string;
  from: string;
  to: string;
}): Promise<FoodLogEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('food_log_entries')
    .select('*')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .gte('logged_on', input.from)
    .lte('logged_on', input.to)
    .order('logged_on', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => foodLogFromRow(row as FoodLogRow));
}

type SharePrefsRow = {
  share_food_log: boolean;
  share_goals: boolean;
  share_steps: boolean;
  share_weight: boolean;
  share_height: boolean;
  share_sleep: boolean;
  share_mood: boolean;
};

function sharePrefsFromRow(row: SharePrefsRow | null | undefined): NutritionSharePrefs {
  if (!row) return { ...DEFAULT_SHARE };
  return {
    shareFoodLog: Boolean(row.share_food_log),
    shareGoals: Boolean(row.share_goals),
    shareSteps: Boolean(row.share_steps),
    shareWeight: Boolean(row.share_weight),
    shareHeight: Boolean(row.share_height),
    shareSleep: Boolean(row.share_sleep),
    shareMood: Boolean(row.share_mood),
  };
}

export async function ensureNutritionSharePrefs(input: {
  householdId: string;
  personId: string;
  userId: string;
}): Promise<NutritionSharePrefs> {
  if (!supabase) return { ...DEFAULT_SHARE };
  const { data: existing, error: loadError } = await supabase
    .from('nutrition_share_prefs')
    .select(SHARE_COLUMNS)
    .eq('person_id', input.personId)
    .maybeSingle();
  if (loadError) throw loadError;
  if (existing) return sharePrefsFromRow(existing as SharePrefsRow);

  const { data, error } = await supabase
    .from('nutrition_share_prefs')
    .insert({
      household_id: input.householdId,
      person_id: input.personId,
      user_id: input.userId,
    })
    .select(SHARE_COLUMNS)
    .single();
  if (error) {
    // Race: another insert won — reload.
    const { data: again, error: againError } = await supabase
      .from('nutrition_share_prefs')
      .select(SHARE_COLUMNS)
      .eq('person_id', input.personId)
      .maybeSingle();
    if (againError) throw againError;
    if (again) return sharePrefsFromRow(again as SharePrefsRow);
    throw error;
  }
  return sharePrefsFromRow(data as SharePrefsRow);
}

export async function saveNutritionSharePrefs(input: {
  householdId: string;
  personId: string;
  userId: string;
  prefs: NutritionSharePrefs;
}): Promise<NutritionSharePrefs> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase
    .from('nutrition_share_prefs')
    .upsert(
      {
        household_id: input.householdId,
        person_id: input.personId,
        user_id: input.userId,
        share_food_log: input.prefs.shareFoodLog,
        share_goals: input.prefs.shareGoals,
        share_steps: input.prefs.shareSteps,
        share_weight: input.prefs.shareWeight,
        share_height: input.prefs.shareHeight,
        share_sleep: input.prefs.shareSleep,
        share_mood: input.prefs.shareMood,
      },
      { onConflict: 'person_id' },
    )
    .select(SHARE_COLUMNS)
    .single();
  if (error) throw error;
  return sharePrefsFromRow(data as SharePrefsRow);
}

type BodyMetricsRow = {
  weight_kg: number | null;
  height_cm: number | null;
  sex: NutritionSex | null;
  activity: NutritionActivity;
};

function bodyMetricsFromRow(
  row: BodyMetricsRow | null | undefined,
  share?: NutritionSharePrefs | null,
  isOwner = true,
): NutritionBodyMetrics {
  if (!row) return { ...DEFAULT_METRICS };
  const showWeight = isOwner || Boolean(share?.shareWeight);
  const showHeight = isOwner || Boolean(share?.shareHeight);
  return {
    weightKg: showWeight && row.weight_kg != null ? Number(row.weight_kg) : null,
    heightCm: showHeight && row.height_cm != null ? Number(row.height_cm) : null,
    sex: isOwner || showWeight || showHeight ? row.sex : null,
    activity: row.activity ?? 'moderate',
  };
}

export async function loadNutritionBodyMetrics(input: {
  householdId: string;
  personId: string;
  isOwner?: boolean;
  share?: NutritionSharePrefs | null;
}): Promise<NutritionBodyMetrics> {
  if (!supabase) return { ...DEFAULT_METRICS };
  const { data, error } = await supabase
    .from('nutrition_body_metrics')
    .select('weight_kg, height_cm, sex, activity')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .maybeSingle();
  if (error) throw error;
  return bodyMetricsFromRow(data as BodyMetricsRow | null, input.share, input.isOwner ?? true);
}

export async function saveNutritionBodyMetrics(input: {
  householdId: string;
  personId: string;
  metrics: NutritionBodyMetrics;
}): Promise<NutritionBodyMetrics> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase
    .from('nutrition_body_metrics')
    .upsert(
      {
        household_id: input.householdId,
        person_id: input.personId,
        weight_kg: input.metrics.weightKg,
        height_cm: input.metrics.heightCm,
        sex: input.metrics.sex,
        activity: input.metrics.activity,
      },
      { onConflict: 'person_id' },
    )
    .select('weight_kg, height_cm, sex, activity')
    .single();
  if (error) throw error;
  return bodyMetricsFromRow(data as BodyMetricsRow, null, true);
}

export async function loadDailySteps(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
}): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase
    .from('nutrition_daily_steps')
    .select('steps')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .eq('logged_on', input.loggedOn)
    .maybeSingle();
  if (error) throw error;
  return data?.steps ?? 0;
}

export async function loadDailyStepsRange(input: {
  householdId: string;
  personId: string;
  from: string;
  to: string;
}): Promise<Record<string, number>> {
  if (!supabase) return {};
  const { data, error } = await supabase
    .from('nutrition_daily_steps')
    .select('logged_on, steps')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .gte('logged_on', input.from)
    .lte('logged_on', input.to);
  if (error) throw error;
  const byDay: Record<string, number> = {};
  for (const row of data ?? []) {
    byDay[String(row.logged_on)] = Number(row.steps) || 0;
  }
  return byDay;
}

export async function saveDailySteps(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
  steps: number;
}): Promise<number> {
  if (!supabase) throw new Error('Supabase is not configured');
  const steps = Math.max(0, Math.min(200000, Math.round(input.steps)));
  const { data, error } = await supabase
    .from('nutrition_daily_steps')
    .upsert(
      {
        household_id: input.householdId,
        person_id: input.personId,
        logged_on: input.loggedOn,
        steps,
      },
      { onConflict: 'person_id,logged_on' },
    )
    .select('steps')
    .single();
  if (error) throw error;
  return data.steps;
}

// ---------------------------------------------------------------------------
// Wellbeing: sleep + mood
// ---------------------------------------------------------------------------

type SleepRow = { logged_on: string; hours: number | string; quality: number | null };
type MoodRow = { logged_on: string; score: number; note: string | null };

function sleepFromRow(row: SleepRow): NutritionDailySleep {
  return {
    loggedOn: String(row.logged_on),
    hours: Number(row.hours) || 0,
    quality: row.quality ?? null,
  };
}

function moodFromRow(row: MoodRow): NutritionDailyMood {
  return { loggedOn: String(row.logged_on), score: row.score, note: row.note ?? null };
}

export async function loadSleepRange(input: {
  householdId: string;
  personId: string;
  from: string;
  to: string;
}): Promise<Record<string, NutritionDailySleep>> {
  if (!supabase) return {};
  const { data, error } = await supabase
    .from('nutrition_daily_sleep')
    .select('logged_on, hours, quality')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .gte('logged_on', input.from)
    .lte('logged_on', input.to);
  if (error) throw error;
  const byDay: Record<string, NutritionDailySleep> = {};
  for (const row of (data ?? []) as SleepRow[]) {
    const item = sleepFromRow(row);
    byDay[item.loggedOn] = item;
  }
  return byDay;
}

export async function saveDailySleep(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
  hours: number;
  quality: number | null;
}): Promise<NutritionDailySleep> {
  if (!supabase) throw new Error('Supabase is not configured');
  const hours = Math.max(0, Math.min(24, Math.round(input.hours * 4) / 4));
  const quality = input.quality == null ? null : Math.max(1, Math.min(5, Math.round(input.quality)));
  const { data, error } = await supabase
    .from('nutrition_daily_sleep')
    .upsert(
      {
        household_id: input.householdId,
        person_id: input.personId,
        logged_on: input.loggedOn,
        hours,
        quality,
      },
      { onConflict: 'person_id,logged_on' },
    )
    .select('logged_on, hours, quality')
    .single();
  if (error) throw error;
  return sleepFromRow(data as SleepRow);
}

export async function loadMoodRange(input: {
  householdId: string;
  personId: string;
  from: string;
  to: string;
}): Promise<Record<string, NutritionDailyMood>> {
  if (!supabase) return {};
  const { data, error } = await supabase
    .from('nutrition_daily_mood')
    .select('logged_on, score, note')
    .eq('household_id', input.householdId)
    .eq('person_id', input.personId)
    .gte('logged_on', input.from)
    .lte('logged_on', input.to);
  if (error) throw error;
  const byDay: Record<string, NutritionDailyMood> = {};
  for (const row of (data ?? []) as MoodRow[]) {
    const item = moodFromRow(row);
    byDay[item.loggedOn] = item;
  }
  return byDay;
}

export async function saveDailyMood(input: {
  householdId: string;
  personId: string;
  loggedOn: string;
  score: number;
  note: string | null;
}): Promise<NutritionDailyMood> {
  if (!supabase) throw new Error('Supabase is not configured');
  const score = Math.max(1, Math.min(5, Math.round(input.score)));
  const note = input.note?.trim().slice(0, 280) || null;
  const { data, error } = await supabase
    .from('nutrition_daily_mood')
    .upsert(
      {
        household_id: input.householdId,
        person_id: input.personId,
        logged_on: input.loggedOn,
        score,
        note,
      },
      { onConflict: 'person_id,logged_on' },
    )
    .select('logged_on, score, note')
    .single();
  if (error) throw error;
  return moodFromRow(data as MoodRow);
}
