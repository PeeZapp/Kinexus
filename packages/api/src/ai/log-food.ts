import { asNumber, parseJsonObject } from '../recipe-draft.js';
import type { AiDraftResult } from './extract.js';
import type { AiImageInput } from './provider.js';
import { completeResolved, type ResolvedAiClient } from './resolve.js';

export type FoodLogEstimate = {
  name: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  note?: string;
};

function normalizeFoodEstimate(raw: Record<string, unknown>): FoodLogEstimate {
  const name = String(raw.name ?? raw.meal_name ?? '').trim() || 'Meal';
  const noteRaw = String(raw.note ?? raw.notes ?? '').trim();
  return {
    name: name.slice(0, 160),
    calories: asNumber(raw.calories),
    protein: asNumber(raw.protein),
    carbs: asNumber(raw.carbs),
    fat: asNumber(raw.fat),
    note: noteRaw ? noteRaw.slice(0, 500) : undefined,
  };
}

export async function logFoodFromTextWithAi(
  resolved: ResolvedAiClient,
  text: string,
): Promise<AiDraftResult<FoodLogEstimate>> {
  const out = await completeResolved(resolved, {
    json: true,
    maxTokens: 400,
    prompt: `Estimate nutrition for a meal the user already ate.

User description:
"""
${text}
"""

Return ONLY JSON:
{
  "name": string,
  "calories": number,
  "protein": number,
  "carbs": number,
  "fat": number,
  "note": string
}

Use whole numbers. Protein, carbs, and fat are grams. Calories are kcal for the portion described.
Keep name short. note is optional clarifying text.`,
  });
  return {
    value: normalizeFoodEstimate(parseJsonObject(out.text)),
    provider: out.provider,
    resultsMayVary: out.resultsMayVary,
  };
}

export async function logFoodFromPhotoWithAi(
  resolved: ResolvedAiClient,
  images: AiImageInput[],
  hint?: string,
): Promise<AiDraftResult<FoodLogEstimate>> {
  const out = await completeResolved(resolved, {
    json: true,
    images,
    maxTokens: 400,
    prompt: `Estimate nutrition for the meal shown in the photo.
${hint ? `User hint: ${hint}\n` : ''}
Return ONLY JSON:
{
  "name": string,
  "calories": number,
  "protein": number,
  "carbs": number,
  "fat": number,
  "note": string
}

Use whole numbers. Protein, carbs, and fat are grams. Calories are kcal for the visible portion.
Keep name short. note is optional.`,
  });
  return {
    value: normalizeFoodEstimate(parseJsonObject(out.text)),
    provider: out.provider,
    resultsMayVary: out.resultsMayVary,
  };
}
