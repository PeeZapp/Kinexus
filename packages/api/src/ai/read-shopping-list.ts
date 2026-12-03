import { parseJsonObject } from '../recipe-draft.js';
import type { AiImageInput } from './provider.js';
import { completeResolved, type ResolvedAiClient } from './resolve.js';
import type { AiDraftResult } from './extract.js';

export type ShoppingListPhotoItem = {
  name: string;
  amount: string | null;
};

export type ShoppingListPhotoResult = {
  items: ShoppingListPhotoItem[];
  skipped: number;
};

const MAX_ITEMS = 100;
const NOISE_LINE = /^(shopping\s*list|groceries|grocery\s*list|to\s*buy|list|total|subtotal)[:.]?$/i;

function clean(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/^[\s\-*•·▪◦☐☑✓✔□■]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Validate AI output: trim, drop headings/blank rows, de-dupe by name (case-insensitive). */
export function normalizeShoppingListRows(raw: unknown): ShoppingListPhotoResult {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? (raw as { items: unknown[] }).items
      : [];
  const items: ShoppingListPhotoItem[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const row of rows) {
    const rec =
      typeof row === 'string'
        ? { name: row }
        : row && typeof row === 'object' && !Array.isArray(row)
          ? (row as Record<string, unknown>)
          : null;
    const name = rec ? clean(rec.name, 120) : '';
    if (!name || NOISE_LINE.test(name) || items.length >= MAX_ITEMS) {
      skipped += 1;
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    const amount = rec ? clean(rec.amount, 40) : '';
    items.push({ name, amount: amount || null });
  }
  return { items, skipped };
}

export async function readShoppingListWithAi(
  resolved: ResolvedAiClient,
  images: AiImageInput[],
): Promise<AiDraftResult<ShoppingListPhotoResult>> {
  const out = await completeResolved(resolved, {
    json: true,
    images,
    prompt: `You read grocery shopping lists from images: screenshots of notes or messages, photos of paper or handwritten lists, or supermarket cart/order screens.

Extract each item to buy. Never invent items that are not visible.
Put quantities or sizes (e.g. "2", "1kg", "x3", "dozen") in "amount", not in "name".
Skip headings, dates, prices, totals and crossed-out items.
Keep names short and plain (e.g. "Bananas", "Full cream milk 2L" → name "Full cream milk", amount "2L").

Return ONLY JSON:
{ "items": [ { "name": string, "amount": string | null } ] }`,
  });
  return {
    value: normalizeShoppingListRows(parseJsonObject(out.text)),
    provider: out.provider,
    resultsMayVary: out.resultsMayVary,
  };
}
