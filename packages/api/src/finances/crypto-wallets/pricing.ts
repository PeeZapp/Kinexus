import { getJson } from './http.js';

export type LlamaCoin = { price: number; symbol?: string; decimals?: number; confidence?: number };

const BATCH = 50;
/** DefiLlama flags DEX-derived prices with a confidence score; low scores are usually spam pools. */
const MIN_CONFIDENCE = 0.9;

/**
 * USD prices from DefiLlama (free, no key). Ids look like `coingecko:bitcoin` or `ethereum:0xabc…`.
 * Missing or low-confidence ids are left out of the map.
 */
export async function fetchLlamaPrices(ids: readonly string[]): Promise<Map<string, LlamaCoin>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, LlamaCoin>();
  for (let i = 0; i < unique.length; i += BATCH) {
    const chunk = unique.slice(i, i + BATCH);
    const url = `https://coins.llama.fi/prices/current/${chunk.map(encodeURIComponent).join(',')}?searchWidth=12h`;
    const body = await getJson<{ coins?: Record<string, LlamaCoin> }>(url).catch(() => null);
    for (const [id, coin] of Object.entries(body?.coins ?? {})) {
      if (!Number.isFinite(coin.price) || coin.price <= 0) continue;
      if (coin.confidence != null && coin.confidence < MIN_CONFIDENCE) continue;
      // DefiLlama lower-cases EVM ids in responses; keep both spellings reachable.
      out.set(id, coin);
      out.set(id.toLowerCase(), coin);
    }
  }
  return out;
}

export function llamaLookup(prices: Map<string, LlamaCoin>, id: string | null | undefined): LlamaCoin | null {
  if (!id) return null;
  return prices.get(id) ?? prices.get(id.toLowerCase()) ?? null;
}
