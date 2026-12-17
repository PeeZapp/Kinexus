import { z } from 'zod';

import type { McpToolDefinition } from '../registry.js';
import type { McpCaller } from '../context.js';
import { writeMcpAudit } from '../audit.js';
import { resolveCallerHousehold } from '../meals/shared.js';
import { getFoodLog, getNutritionGoals } from './reads.js';
import { previewLogFood, previewUpdateFoodLogEntry, type PreviewResult } from './writes.js';

const goalsOutput = z.object({
  scope: z.enum(['person', 'household']),
  calories: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  preset: z.string().nullable(),
});

const logOutput = z.object({
  date: z.string(),
  totals: z.object({
    calories: z.number(),
    protein: z.number(),
    carbs: z.number(),
    fat: z.number(),
  }),
  entries: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      calories: z.number(),
      protein: z.number(),
      carbs: z.number(),
      fat: z.number(),
      source: z.string(),
      note: z.string().nullable(),
      slotKey: z.string().nullable(),
      loggedOn: z.string(),
      createdAt: z.string(),
    }),
  ),
});

const previewResultSchema = z.object({
  kind: z.enum(['preview', 'blocked']),
  previewId: z.string().optional(),
  expiresAt: z.string().optional(),
  tool: z.string().optional(),
  summary: z.string(),
  steps: z.array(z.string()).optional(),
  message: z.string().optional(),
});

async function auditedRead<T>(
  caller: McpCaller,
  tool: string,
  run: () => Promise<T>,
): Promise<T> {
  let householdId: string | null = null;
  try {
    householdId = (await resolveCallerHousehold(caller.client, caller.userId)).householdId;
  } catch {
    householdId = null;
  }
  try {
    const result = await run();
    await writeMcpAudit(caller.client, {
      userId: caller.userId,
      householdId,
      clientId: caller.clientId,
      platform: caller.platform,
      tool,
      mode: 'read',
      success: true,
    });
    return result;
  } catch (err) {
    await writeMcpAudit(caller.client, {
      userId: caller.userId,
      householdId,
      clientId: caller.clientId,
      platform: caller.platform,
      tool,
      mode: 'read',
      success: false,
      errorKind: err instanceof Error ? err.message.slice(0, 80) : 'error',
    });
    throw err;
  }
}

async function auditedPreview(
  caller: McpCaller,
  tool: string,
  run: () => Promise<PreviewResult>,
): Promise<PreviewResult> {
  let householdId: string | null = null;
  try {
    householdId = (await resolveCallerHousehold(caller.client, caller.userId)).householdId;
  } catch {
    householdId = null;
  }
  try {
    const result = await run();
    await writeMcpAudit(caller.client, {
      userId: caller.userId,
      householdId,
      clientId: caller.clientId,
      platform: caller.platform,
      tool,
      mode: 'preview',
      success: result.kind === 'preview',
    });
    return result;
  } catch (err) {
    await writeMcpAudit(caller.client, {
      userId: caller.userId,
      householdId,
      clientId: caller.clientId,
      platform: caller.platform,
      tool,
      mode: 'preview',
      success: false,
      errorKind: err instanceof Error ? err.message.slice(0, 80) : 'error',
    });
    throw err;
  }
}

export const NUTRITION_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'get_nutrition_goals',
    title: 'Get nutrition goals',
    description: 'Read the caller’s calorie and macro goals (person row if present, else household default).',
    inputSchema: z.object({}),
    outputSchema: goalsOutput,
    scope: 'nutrition:read',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    handler: async (_args, caller) => auditedRead(caller, 'get_nutrition_goals', () => getNutritionGoals(caller)),
  },
  {
    name: 'get_food_log',
    title: 'Get food log',
    description: 'Read the caller’s food log entries and totals for a date (defaults to today).',
    inputSchema: z.object({ date: z.string().optional() }),
    outputSchema: logOutput,
    scope: 'nutrition:read',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    handler: async (args, caller) => auditedRead(caller, 'get_food_log', () => getFoodLog(caller, args)),
  },
  {
    name: 'preview_log_food',
    title: 'Preview log food',
    description:
      'Preview logging a meal for the caller. Confirm with commit. Macros only: name, calories, protein, carbs, fat.',
    inputSchema: z.object({
      name: z.string(),
      calories: z.number().optional(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
      note: z.string().optional(),
      date: z.string().optional(),
      slotKey: z.string().optional(),
    }),
    outputSchema: previewResultSchema,
    scope: 'nutrition:write',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    handler: async (args, caller) =>
      auditedPreview(caller, 'preview_log_food', () => previewLogFood(caller, args)),
  },
  {
    name: 'preview_update_food_log_entry',
    title: 'Preview update food log entry',
    description:
      'Preview correcting an existing food log entry for the caller (name, macros, note, slot). Use get_food_log for the id. Confirm with commit. Does not delete, move days, or change goals.',
    inputSchema: z.object({
      entryId: z.string(),
      name: z.string().optional(),
      calories: z.number().optional(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
      note: z.string().nullable().optional(),
      slotKey: z.string().nullable().optional(),
    }),
    outputSchema: previewResultSchema,
    scope: 'nutrition:write',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    handler: async (args, caller) =>
      auditedPreview(caller, 'preview_update_food_log_entry', () => previewUpdateFoodLogEntry(caller, args)),
  },
];
