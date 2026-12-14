import type { SupabaseClient } from '@supabase/supabase-js';

import { resolveCallerHousehold } from '../meals/shared.js';

export const PERSON_REQUIRED = 'Link your profile to a household person before logging food.';

export async function resolveCallerPersonId(
  client: SupabaseClient,
  userId: string,
  householdId: string,
): Promise<string> {
  const { data, error } = await client
    .from('household_people')
    .select('id')
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.id) throw new Error(PERSON_REQUIRED);
  return data.id as string;
}

export async function resolveNutritionCaller(client: SupabaseClient, userId: string) {
  const { householdId } = await resolveCallerHousehold(client, userId);
  const personId = await resolveCallerPersonId(client, userId, householdId);
  return { householdId, personId };
}

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
