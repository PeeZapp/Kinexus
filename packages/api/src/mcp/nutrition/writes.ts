import { normalizeMacros } from '@kinexus/domain';

import { createWritePreview, commitWritePreview } from '../preview.js';
import type { McpCaller } from '../context.js';
import { resolveNutritionCaller, todayIso } from './shared.js';

export type NutritionWriteAction = {
  action: 'log_food';
  loggedOn: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  note: string | null;
  slotKey: string | null;
};

export type PreviewResult =
  | {
      kind: 'preview';
      previewId: string;
      expiresAt: string;
      tool: string;
      summary: string;
      steps: string[];
    }
  | {
      kind: 'blocked';
      summary: string;
      message: string;
    };

export const NUTRITION_PREVIEW_TOOLS = ['preview_log_food'] as const;

export async function previewLogFood(
  caller: McpCaller,
  input: {
    name: string;
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    note?: string;
    date?: string;
    slotKey?: string;
  },
): Promise<PreviewResult> {
  const { householdId } = await resolveNutritionCaller(caller.client, caller.userId);
  const name = String(input.name ?? '').trim();
  if (!name) {
    return { kind: 'blocked', summary: 'Could not log food', message: 'Provide a meal name.' };
  }
  const macros = normalizeMacros(input);
  const loggedOn = input.date?.trim() || todayIso();
  const note = input.note?.trim() || null;
  const slotKey = input.slotKey?.trim() || null;
  const payload: NutritionWriteAction = {
    action: 'log_food',
    loggedOn,
    name: name.slice(0, 160),
    ...macros,
    note,
    slotKey,
  };
  const { previewId, expiresAt } = await createWritePreview(caller.client, {
    userId: caller.userId,
    householdId,
    clientId: caller.clientId,
    tool: 'preview_log_food',
    payload,
  });
  return {
    kind: 'preview',
    previewId,
    expiresAt,
    tool: 'preview_log_food',
    summary: `Log "${payload.name}" on ${loggedOn} (${payload.calories} kcal)`,
    steps: ['Insert food_log_entries row for the caller’s linked person'],
  };
}

export async function commitNutritionPreview(
  caller: McpCaller,
  args: { previewId: string },
): Promise<{ ok: true; tool: string; affectedIds: string[]; result: Record<string, unknown> }> {
  const committed = await commitWritePreview(caller.client, {
    userId: caller.userId,
    previewId: args.previewId,
    tool: 'preview_log_food',
  });
  if (!committed.ok) throw new Error(`Preview ${committed.reason}`);
  const payload = committed.preview.payload as NutritionWriteAction;
  if (payload.action !== 'log_food') throw new Error('Unknown nutrition preview action');

  const { householdId, personId } = await resolveNutritionCaller(caller.client, caller.userId);
  const { data, error } = await caller.client
    .from('food_log_entries')
    .insert({
      household_id: householdId,
      person_id: personId,
      logged_on: payload.loggedOn,
      slot_key: payload.slotKey,
      name: payload.name,
      calories: payload.calories,
      protein: payload.protein,
      carbs: payload.carbs,
      fat: payload.fat,
      source: 'mcp',
      note: payload.note,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  return {
    ok: true,
    tool: committed.preview.tool,
    affectedIds: [String(data.id)],
    result: { entryId: data.id, loggedOn: payload.loggedOn, name: payload.name },
  };
}
