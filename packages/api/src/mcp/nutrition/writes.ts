import { normalizeMacros } from '@kinexus/domain';

import { createWritePreview, commitWritePreview } from '../preview.js';
import type { McpCaller } from '../context.js';
import { resolveNutritionCaller, todayIso } from './shared.js';

export type NutritionWriteAction =
  | {
      action: 'log_food';
      loggedOn: string;
      name: string;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      note: string | null;
      slotKey: string | null;
    }
  | {
      action: 'update_food_log_entry';
      entryId: string;
      name?: string;
      calories?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      note?: string | null;
      slotKey?: string | null;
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

export const NUTRITION_PREVIEW_TOOLS = ['preview_log_food', 'preview_update_food_log_entry'] as const;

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

export async function previewUpdateFoodLogEntry(
  caller: McpCaller,
  input: {
    entryId: string;
    name?: string;
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    note?: string | null;
    slotKey?: string | null;
  },
): Promise<PreviewResult> {
  const { householdId, personId } = await resolveNutritionCaller(caller.client, caller.userId);
  const entryId = String(input.entryId ?? '').trim();
  if (!entryId) {
    return { kind: 'blocked', summary: 'Could not update food log', message: 'Provide an entry id from get_food_log.' };
  }

  const { data: row, error } = await caller.client
    .from('food_log_entries')
    .select('id, name, calories, protein, carbs, fat, note, slot_key, person_id, household_id')
    .eq('id', entryId)
    .eq('household_id', householdId)
    .eq('person_id', personId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) {
    return { kind: 'blocked', summary: 'Not found', message: 'Food log entry not found for your profile.' };
  }

  const hasName = input.name !== undefined;
  const hasNote = input.note !== undefined;
  const hasSlot = input.slotKey !== undefined;
  const hasMacros =
    input.calories !== undefined ||
    input.protein !== undefined ||
    input.carbs !== undefined ||
    input.fat !== undefined;

  if (!hasName && !hasNote && !hasSlot && !hasMacros) {
    return {
      kind: 'blocked',
      summary: 'Nothing to update',
      message: 'Provide name, macros, note, and/or slotKey.',
    };
  }

  const patch: Extract<NutritionWriteAction, { action: 'update_food_log_entry' }> = {
    action: 'update_food_log_entry',
    entryId: String(row.id),
  };
  const summaryParts: string[] = [];

  if (hasName) {
    const name = String(input.name ?? '').trim();
    if (!name) {
      return { kind: 'blocked', summary: 'Could not update food log', message: 'Name cannot be empty.' };
    }
    patch.name = name.slice(0, 160);
    if (patch.name !== String(row.name ?? '')) summaryParts.push(`rename to "${patch.name}"`);
  }

  if (hasMacros) {
    const macros = normalizeMacros({
      calories: input.calories ?? row.calories,
      protein: input.protein ?? row.protein,
      carbs: input.carbs ?? row.carbs,
      fat: input.fat ?? row.fat,
    });
    if (input.calories !== undefined) patch.calories = macros.calories;
    if (input.protein !== undefined) patch.protein = macros.protein;
    if (input.carbs !== undefined) patch.carbs = macros.carbs;
    if (input.fat !== undefined) patch.fat = macros.fat;
    summaryParts.push(
      `macros ${macros.calories} kcal / P${macros.protein} C${macros.carbs} F${macros.fat}`,
    );
  }

  if (hasNote) {
    const note = input.note == null ? null : String(input.note).trim() || null;
    patch.note = note;
    summaryParts.push(note ? `note "${note.slice(0, 40)}"` : 'clear note');
  }

  if (hasSlot) {
    const slotKey = input.slotKey == null ? null : String(input.slotKey).trim() || null;
    patch.slotKey = slotKey;
    summaryParts.push(slotKey ? `slot ${slotKey}` : 'clear slot');
  }

  if (summaryParts.length === 0) {
    return {
      kind: 'blocked',
      summary: 'Nothing to update',
      message: 'Values match the current entry.',
    };
  }

  const { previewId, expiresAt } = await createWritePreview(caller.client, {
    userId: caller.userId,
    householdId,
    clientId: caller.clientId,
    tool: 'preview_update_food_log_entry',
    payload: patch,
  });
  return {
    kind: 'preview',
    previewId,
    expiresAt,
    tool: 'preview_update_food_log_entry',
    summary: `Update "${String(row.name)}": ${summaryParts.join(', ')}`,
    steps: [`Patch food_log_entries ${row.id}`],
  };
}

async function peekPreviewTool(
  client: McpCaller['client'],
  userId: string,
  previewId: string,
): Promise<string> {
  const { data, error } = await client
    .from('mcp_previews')
    .select('tool')
    .eq('id', previewId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.tool) throw new Error('Preview missing');
  return data.tool as string;
}

export async function commitNutritionPreview(
  caller: McpCaller,
  args: { previewId: string },
): Promise<{ ok: true; tool: string; affectedIds: string[]; result: Record<string, unknown> }> {
  const tool = await peekPreviewTool(caller.client, caller.userId, args.previewId);
  if (!(NUTRITION_PREVIEW_TOOLS as readonly string[]).includes(tool)) {
    throw new Error(`Unknown nutrition preview tool "${tool}"`);
  }
  const committed = await commitWritePreview(caller.client, {
    userId: caller.userId,
    previewId: args.previewId,
    tool,
  });
  if (!committed.ok) throw new Error(`Preview ${committed.reason}`);
  const payload = committed.preview.payload as NutritionWriteAction;
  const { householdId, personId } = await resolveNutritionCaller(caller.client, caller.userId);

  if (payload.action === 'log_food') {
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

  if (payload.action === 'update_food_log_entry') {
    const patch: Record<string, unknown> = {};
    if (payload.name !== undefined) patch.name = payload.name;
    if (payload.calories !== undefined) patch.calories = payload.calories;
    if (payload.protein !== undefined) patch.protein = payload.protein;
    if (payload.carbs !== undefined) patch.carbs = payload.carbs;
    if (payload.fat !== undefined) patch.fat = payload.fat;
    if (payload.note !== undefined) patch.note = payload.note;
    if (payload.slotKey !== undefined) patch.slot_key = payload.slotKey;

    const { data, error } = await caller.client
      .from('food_log_entries')
      .update(patch)
      .eq('id', payload.entryId)
      .eq('household_id', householdId)
      .eq('person_id', personId)
      .select('id, name, calories, protein, carbs, fat, note, slot_key')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Food log entry not found');

    return {
      ok: true,
      tool: committed.preview.tool,
      affectedIds: [String(data.id)],
      result: {
        entryId: data.id,
        name: data.name,
        calories: data.calories,
        protein: data.protein,
        carbs: data.carbs,
        fat: data.fat,
        note: data.note,
        slotKey: data.slot_key,
      },
    };
  }

  const _exhaustive: never = payload;
  throw new Error(`Unknown nutrition preview action ${(_exhaustive as { action: string }).action}`);
}
