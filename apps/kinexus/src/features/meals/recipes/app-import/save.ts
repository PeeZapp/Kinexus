import { estimateRecipeNutrition, nutritionCoverageLow, type Recipe } from '@kinexus/domain';

import { recipeToInsert } from '@/src/features/meals/mappers';
import { mirrorRecipeImage } from '@/src/lib/meals-api';
import { supabase } from '@/src/lib/supabase';

import type { ImportedRecipe } from './common';

const BUCKET = 'recipe-images';
const CHUNK = 25;
const MAX_IMAGE_BYTES = 5_242_880;

export type ImportProgress = { done: number; total: number; phase: 'recipes' | 'photos' };
export type ImportOutcome = { saved: number; failed: { name: string; error: string }[]; photosFailed: number };

/** Local (no-AI) nutrition when the ingredient list is well enough covered. */
function withNutrition(draft: Omit<Recipe, 'id' | 'householdId'>): Omit<Recipe, 'id' | 'householdId'> {
  if (draft.calories != null || !draft.ingredients?.length) return draft;
  const estimate = estimateRecipeNutrition(draft.ingredients, draft.servings || 1);
  if (!estimate || nutritionCoverageLow(estimate)) return draft;
  return { ...draft, calories: estimate.calories, protein: estimate.protein, carbs: estimate.carbs, fat: estimate.fat };
}

async function uploadBytes(householdId: string, recipeId: string, data: Uint8Array, mime: string) {
  if (!supabase) throw new Error('Supabase is not configured');
  if (data.byteLength > MAX_IMAGE_BYTES) throw new Error('Image too large');
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const path = `${householdId}/imports/${recipeId}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, data, { contentType: mime, upsert: true });
  if (error) throw error;
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error: updateError } = await supabase
    .from('recipes')
    .update({ image_url: url })
    .eq('id', recipeId)
    .eq('household_id', householdId);
  if (updateError) throw updateError;
}

/** Insert many imported recipes into the household library, then attach photos. */
export async function saveImportedRecipes(
  householdId: string,
  items: readonly ImportedRecipe[],
  onProgress: (p: ImportProgress) => void,
): Promise<ImportOutcome> {
  if (!supabase) throw new Error('Supabase is not configured');
  const failed: ImportOutcome['failed'] = [];
  const withIds: { id: string; item: ImportedRecipe }[] = [];

  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    const rows = chunk.map((item) => recipeToInsert(householdId, { ...withNutrition(item.draft), imageUrl: undefined }));
    const { data, error } = await supabase.from('recipes').insert(rows).select('id');
    if (error || !data || data.length !== chunk.length) {
      // Fall back to one-by-one so one bad recipe doesn't sink the batch.
      for (const item of chunk) {
        const { data: one, error: oneError } = await supabase
          .from('recipes')
          .insert(recipeToInsert(householdId, { ...withNutrition(item.draft), imageUrl: undefined }))
          .select('id')
          .single();
        if (oneError || !one) failed.push({ name: item.draft.name, error: oneError?.message ?? 'Could not save' });
        else withIds.push({ id: one.id, item });
      }
    } else {
      data.forEach((row, index) => withIds.push({ id: row.id, item: chunk[index] }));
    }
    onProgress({ done: Math.min(i + CHUNK, items.length), total: items.length, phase: 'recipes' });
  }

  const withPhotos = withIds.filter((entry) => entry.item.image);
  let photosFailed = 0;
  let photosDone = 0;
  const queue = [...withPhotos];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const image = next.item.image!;
      try {
        if (image.kind === 'bytes') await uploadBytes(householdId, next.id, image.data, image.mime);
        else {
          const { error } = await supabase!.from('recipes').update({ image_url: image.url }).eq('id', next.id);
          if (error) throw error;
          await mirrorRecipeImage(next.id, image.url);
        }
      } catch {
        photosFailed += 1;
      }
      photosDone += 1;
      onProgress({ done: photosDone, total: withPhotos.length, phase: 'photos' });
    }
  };
  await Promise.all([worker(), worker(), worker()]);

  return { saved: withIds.length, failed, photosFailed };
}
