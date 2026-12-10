/**
 * Pull cover images for public catalog recipes that have a source_url but no image_url.
 *
 * Dry-run by default. Apply with --apply.
 *
 *   pnpm --filter @kinexus/api exec tsx scripts/backfill-catalog-source-images.ts
 *   pnpm --filter @kinexus/api exec tsx scripts/backfill-catalog-source-images.ts --apply
 *   pnpm --filter @kinexus/api exec tsx scripts/backfill-catalog-source-images.ts --limit=5
 *
 * Needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from '@supabase/supabase-js';
import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { absoluteHttpImage } from '../src/recipes/page-image.js';
import { resolveRecipeImageUrl, RECIPE_IMAGE_BUCKET } from '../src/recipes/source-image.js';
import { assertPublicHttpUrl, assertResolvedPublicHost, defaultHostnameLookup } from '../src/scrape/ssrf.js';

const here = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(here, '../../../.env') });
loadEnv({ path: resolve(here, '../../../apps/kinexus/.env') });
loadEnv({ path: resolve(here, '../.env') });

const apply = process.argv.includes('--apply');
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : null;

const supabaseUrl =
  process.env.SUPABASE_URL?.trim() ||
  process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
  '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

if (!supabaseUrl || !serviceKey) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const MAX_BYTES = 5_242_880;
const MIN_BYTES = 800;
const UA = 'KinexusCatalogImageBackfill/1.0 (recipe cover fill; polite; contact via project)';

type Row = {
  id: string;
  name: string;
  source_url: string;
};

let query = admin
  .from('recipes')
  .select('id, name, source_url')
  .is('household_id', null)
  .eq('is_public', true)
  .eq('removed', false)
  .not('source_url', 'is', null)
  .is('image_url', null)
  .order('name');

if (limit && Number.isFinite(limit) && limit > 0) {
  query = query.limit(limit);
}

const { data, error } = await query;
if (error) {
  console.error(error.message);
  process.exit(1);
}

const rows = ((data ?? []) as Row[]).filter((row) => row.source_url?.trim());
console.info(
  `[backfill-catalog-source-images] mode=${apply ? 'apply' : 'dry-run'} candidates=${rows.length}`,
);

function sleep(ms: number) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function sniff(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

async function downloadImage(url: string): Promise<{ bytes: Uint8Array; mime: string; ext: string } | null> {
  let current = url;
  for (let hop = 0; hop < 4; hop += 1) {
    let parsed;
    try {
      parsed = assertPublicHttpUrl(current);
      await assertResolvedPublicHost(parsed.hostname, defaultHostnameLookup);
    } catch {
      return null;
    }

    let response: Response;
    try {
      response = await fetch(current, {
        headers: {
          'User-Agent': UA,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer: 'https://en.wikipedia.org/',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      return null;
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) return null;
      current = new URL(location, current).href;
      continue;
    }
    if (response.status === 429) return null;
    if (!response.ok || !response.body) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < MIN_BYTES || bytes.byteLength > MAX_BYTES) return null;
    const kind = sniff(bytes);
    if (!kind) return null;
    return { bytes, ...kind };
  }
  return null;
}

async function downloadWithRetry(url: string): Promise<{ bytes: Uint8Array; mime: string; ext: string } | null> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const file = await downloadImage(url);
    if (file) return file;
    // Wikimedia rate-limits bursts; back off and try again.
    await sleep(2_500 * (attempt + 1));
  }
  // Last resort: bare original if we were on a thumb path.
  if (url.includes('/commons/thumb/')) {
    const bare = url.replace('/commons/thumb/', '/commons/').replace(/\/\d+px-[^/]+$/, '');
    if (bare !== url) {
      await sleep(2_000);
      return downloadImage(bare);
    }
  }
  return null;
}

const TITLE_ALIASES: Record<string, string[]> = {
  'Alabama white sauce': ['Barbecue sauce', 'Mayonnaise'],
  'Anchovy herb salsa verde': ['Salsa verde', 'Green sauce'],
  'Cayenne hot sauce': ['Hot sauce', 'Chili sauce and paste'],
  'Chile lime marinade': ['Mojo (sauce)', 'Marinade'],
  'Dry rub': ['Spice rub', 'Barbecue'],
  'Indian curry marinade': ['Curry', 'Indian cuisine'],
  'Onion marmalade': ['Caramelized onion', 'Onion'],
  'Spicy carrot aioli': ['Aioli', 'Garlic sauce'],
  'Tomato salsa': ['Pico de gallo', 'Salsa (sauce)'],
};

async function wikipediaSummaryImage(title: string): Promise<string | undefined> {
  const response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return undefined;
  const body = (await response.json()) as {
    type?: string;
    originalimage?: { source?: string };
    thumbnail?: { source?: string };
  };
  if (body.type === 'disambiguation') return undefined;
  return absoluteHttpImage(body.originalimage?.source || body.thumbnail?.source, 'https://en.wikipedia.org/');
}

async function wikipediaSearchTitle(query: string): Promise<string | undefined> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'opensearch');
  url.searchParams.set('search', query);
  url.searchParams.set('limit', '1');
  url.searchParams.set('namespace', '0');
  url.searchParams.set('format', 'json');
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return undefined;
  const body = (await response.json()) as [string, string[], string[], string[]];
  return body[1]?.[0];
}

async function wikipediaImageForName(name: string): Promise<string | undefined> {
  for (const title of wikipediaTitleCandidates(name)) {
    try {
      const url = await wikipediaSummaryImage(title);
      if (url) return url;
    } catch {
      // try next title
    }
    await sleep(500);
  }

  try {
    const searched = await wikipediaSearchTitle(name);
    if (searched) {
      const url = await wikipediaSummaryImage(searched);
      if (url) return url;
    }
  } catch {
    // ignore search failures
  }
  return undefined;
}

function wikipediaTitleCandidates(name: string): string[] {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const out: string[] = [];
  const push = (value: string) => {
    const next = value.trim();
    if (next && !out.includes(next)) out.push(next);
  };
  for (const alias of TITLE_ALIASES[name] ?? []) push(alias);
  push(cleaned);
  push(cleaned.replace(/\s+(sauce|dressing|marinade|stock|rub|dip|oil|gravy|chutney)$/i, ''));
  push(cleaned.replace(/^(basic|crushed|dry|spicy|garlic lemon|italian garlic and herb|buttermilk)\s+/i, ''));
  return out;
}

async function resolveCandidate(row: Row): Promise<{ url: string; via: string } | null> {
  const fromSource = await resolveRecipeImageUrl(row.source_url);
  if (fromSource) return { url: fromSource, via: 'source' };
  const fromWiki = await wikipediaImageForName(row.name);
  if (fromWiki) return { url: fromWiki, via: 'wikipedia' };
  return null;
}

async function storeCatalogImage(recipeId: string, file: { bytes: Uint8Array; mime: string; ext: string }) {
  const path = `catalog/${recipeId}.${file.ext}`;
  const { error: uploadError } = await admin.storage.from(RECIPE_IMAGE_BUCKET).upload(path, file.bytes, {
    contentType: file.mime,
    upsert: true,
  });
  if (uploadError) throw uploadError;
  const { data: pub } = admin.storage.from(RECIPE_IMAGE_BUCKET).getPublicUrl(path);
  const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;
  const { error: updateError } = await admin.from('recipes').update({ image_url: publicUrl }).eq('id', recipeId);
  if (updateError) throw updateError;
  return publicUrl;
}

let ok = 0;
let failed = 0;

for (const row of rows) {
  if (!apply) {
    console.info('dry', row.name, row.source_url);
    ok += 1;
    continue;
  }

  try {
    const candidate = await resolveCandidate(row);
    if (!candidate) {
      failed += 1;
      console.info('fail', row.name, 'no-candidate');
      await sleep(1_500);
      continue;
    }

    const file = await downloadWithRetry(candidate.url);
    if (!file) {
      failed += 1;
      console.info('fail', row.name, 'download', candidate.via, candidate.url);
      await sleep(3_000);
      continue;
    }

    const publicUrl = await storeCatalogImage(row.id, file);
    ok += 1;
    console.info('ok', candidate.via, row.name, publicUrl);
  } catch (err) {
    failed += 1;
    const message = err instanceof Error ? err.message : String(err);
    console.info('fail', row.name, message);
  }

  await sleep(2_500);
}

console.info(`[backfill-catalog-source-images] done ok=${ok} failed=${failed}`);
