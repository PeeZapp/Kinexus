import type { BarcodeFoodProduct } from '@kinexus/domain';
import { normalizeMacros } from '@kinexus/domain';

import { scrubErrorMessage } from '../ai/scrub.js';
import { createServiceClient, isServiceRoleConfigured } from '../supabase-admin.js';

const OFF_USER_AGENT = 'Kinexus/1.0 (https://kinexus.app; nutrition barcode lookup)';
const CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function normalizeBarcode(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 14) return null;
  return digits;
}

function asFinite(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function parseServingGrams(label: string | null | undefined, servingQuantity: unknown): number | null {
  const qty = asFinite(servingQuantity);
  if (qty != null && qty > 0 && qty < 5000) return qty;
  if (!label) return null;
  const match = label.match(/(\d+(?:\.\d+)?)\s*(g|gram|grams|ml)\b/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

type OffNutriments = Record<string, unknown>;

export function macrosFromOffNutriments(nutriments: OffNutriments): {
  calories100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
} | null {
  const calories =
    asFinite(nutriments['energy-kcal_100g']) ??
    asFinite(nutriments.energy_kcal_100g) ??
    (asFinite(nutriments['energy-kj_100g']) != null
      ? Math.round((asFinite(nutriments['energy-kj_100g']) as number) / 4.184)
      : null);
  const protein = asFinite(nutriments.proteins_100g);
  const carbs = asFinite(nutriments.carbohydrates_100g);
  const fat = asFinite(nutriments.fat_100g);
  if (calories == null && protein == null && carbs == null && fat == null) return null;
  const macros = normalizeMacros({
    calories: calories ?? 0,
    protein: protein ?? 0,
    carbs: carbs ?? 0,
    fat: fat ?? 0,
  });
  return {
    calories100g: macros.calories,
    protein100g: macros.protein,
    carbs100g: macros.carbs,
    fat100g: macros.fat,
  };
}

type CacheRow = {
  barcode: string;
  name: string;
  brands: string | null;
  calories_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  serving_qty_g: number | null;
  serving_label: string | null;
  fetched_at: string;
};

function productFromCacheRow(row: CacheRow): BarcodeFoodProduct {
  return {
    barcode: row.barcode,
    name: row.name,
    brands: row.brands,
    calories100g: row.calories_100g,
    protein100g: row.protein_100g,
    carbs100g: row.carbs_100g,
    fat100g: row.fat_100g,
    servingQtyG: row.serving_qty_g == null ? null : Number(row.serving_qty_g),
    servingLabel: row.serving_label,
    cached: true,
  };
}

async function readCache(barcode: string): Promise<BarcodeFoodProduct | null> {
  if (!isServiceRoleConfigured()) return null;
  const admin = createServiceClient();
  const { data, error } = await admin.from('food_barcode_cache').select('*').eq('barcode', barcode).maybeSingle();
  if (error || !data) return null;
  const row = data as CacheRow;
  const age = Date.now() - new Date(String(row.fetched_at)).getTime();
  if (!Number.isFinite(age) || age > CACHE_MAX_AGE_MS) return null;
  return productFromCacheRow(row);
}

async function writeCache(product: Omit<BarcodeFoodProduct, 'cached'>): Promise<void> {
  if (!isServiceRoleConfigured()) return;
  const admin = createServiceClient();
  await admin.from('food_barcode_cache').upsert({
    barcode: product.barcode,
    name: product.name.slice(0, 160),
    brands: product.brands,
    calories_100g: product.calories100g,
    protein_100g: product.protein100g,
    carbs_100g: product.carbs100g,
    fat_100g: product.fat100g,
    serving_qty_g: product.servingQtyG,
    serving_label: product.servingLabel,
    fetched_at: new Date().toISOString(),
  });
}

export async function fetchOpenFoodFactsProduct(barcode: string): Promise<BarcodeFoodProduct | null> {
  const url =
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json` +
    `?fields=code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': OFF_USER_AGENT,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts request failed (${res.status})`);
  const body = (await res.json()) as {
    status?: number;
    product?: {
      product_name?: string;
      product_name_en?: string;
      brands?: string;
      nutriments?: OffNutriments;
      serving_size?: string;
      serving_quantity?: number | string;
    };
  };
  if (body.status !== 1 || !body.product) return null;
  const macros = macrosFromOffNutriments(body.product.nutriments ?? {});
  if (!macros) return null;
  const name =
    String(body.product.product_name ?? body.product.product_name_en ?? '').trim() ||
    String(body.product.brands ?? '').trim() ||
    `Product ${barcode}`;
  const brands = String(body.product.brands ?? '').trim() || null;
  const servingLabel = String(body.product.serving_size ?? '').trim() || null;
  return {
    barcode,
    name: name.slice(0, 160),
    brands: brands ? brands.slice(0, 160) : null,
    ...macros,
    servingQtyG: parseServingGrams(servingLabel, body.product.serving_quantity),
    servingLabel,
    cached: false,
  };
}

export async function handleBarcodeLookup(
  _userId: string,
  body: { barcode?: unknown },
): Promise<{ status: number; body: unknown }> {
  try {
    const barcode = normalizeBarcode(typeof body.barcode === 'string' ? body.barcode : '');
    if (!barcode) {
      return { status: 400, body: { error: 'Enter a valid barcode (8–14 digits)' } };
    }

    const cached = await readCache(barcode);
    if (cached) return { status: 200, body: { product: cached } };

    const product = await fetchOpenFoodFactsProduct(barcode);
    if (!product) {
      return { status: 404, body: { error: 'No nutrition data for that barcode' } };
    }
    await writeCache(product);
    return { status: 200, body: { product: { ...product, cached: false } } };
  } catch (err) {
    return { status: 502, body: { error: scrubErrorMessage(err).slice(0, 200) } };
  }
}
