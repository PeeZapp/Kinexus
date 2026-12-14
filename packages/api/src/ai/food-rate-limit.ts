import { createServiceClient, isServiceRoleConfigured } from '../supabase-admin.js';

/** Platform-credit food estimates per household per UTC day. Household-key calls bypass. */
export const FOOD_AI_PLATFORM_DAILY_LIMIT = 10;

const FOOD_FEATURES = ['log_food_from_text', 'log_food_from_photo'] as const;

function utcDayStartIso(now = new Date()): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return start.toISOString();
}

export async function countFoodAiPlatformCallsToday(householdId: string, now = new Date()): Promise<number> {
  if (!isServiceRoleConfigured()) return 0;
  const admin = createServiceClient();
  const { count, error } = await admin
    .from('ai_usage_log')
    .select('id', { count: 'exact', head: true })
    .eq('household_id', householdId)
    .eq('key_source', 'platform')
    .eq('status', 'ok')
    .in('feature', [...FOOD_FEATURES])
    .gte('created_at', utcDayStartIso(now));
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * Throws rate_limited when this household already used the daily platform food-AI budget.
 * Call only when the resolved client is platform-backed.
 */
export async function assertFoodAiPlatformQuota(householdId: string): Promise<void> {
  const used = await countFoodAiPlatformCallsToday(householdId);
  if (used >= FOOD_AI_PLATFORM_DAILY_LIMIT) {
    throw Object.assign(
      new Error('Daily AI food estimates used — search the catalog or add your AI key'),
      { code: 'rate_limited' as const },
    );
  }
}
