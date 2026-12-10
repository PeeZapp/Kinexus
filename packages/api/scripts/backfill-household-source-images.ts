/**
 * Remirror household recipe covers that are missing or still hotlinked
 * (expired fbcdn / tiktok CDN URLs, etc.).
 *
 * Dry-run by default. Apply with --apply.
 *
 *   pnpm --filter @kinexus/api exec tsx scripts/backfill-household-source-images.ts
 *   pnpm --filter @kinexus/api exec tsx scripts/backfill-household-source-images.ts --apply
 */
import { createClient } from '@supabase/supabase-js';
import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { absoluteHttpImage } from '../src/recipes/page-image.js';
import { resolveRecipeImageUrl, RECIPE_IMAGE_BUCKET } from '../src/recipes/source-image.js';
import { assertPublicHttpUrl, assertResolvedPublicHost, defaultHostnameLookup } from '../src/scrape/ssrf.js';

const here = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(here, '../.env') });

const apply = process.argv.includes('--apply');
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : null;

const supabaseUrl =
  process.env.SUPABASE_URL?.trim() ||
  process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ||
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
const UA = 'KinexusHouseholdImageBackfill/1.0 (mirror recipe covers)';

type Row = {
  id: string;
  name: string;
  household_id: string;
  source_url: string | null;
  image_url: string | null;
};

function isStored(url: string | null | undefined): boolean {
  return Boolean(url?.includes(`/storage/v1/object/public/${RECIPE_IMAGE_BUCKET}/`));
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function sniff(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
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
  for (let hop = 0; hop < 5; hop += 1) {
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
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer: `${parsed.origin}/`,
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
    if (!response.ok || !response.body) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < MIN_BYTES || bytes.byteLength > MAX_BYTES) return null;
    const kind = sniff(bytes);
    if (!kind) return null;
    return { bytes, ...kind };
  }
  return null;
}

async function downloadWithRetry(url: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const file = await downloadImage(url);
    if (file) return file;
    await sleep(1_500 * (attempt + 1));
  }
  return null;
}

async function candidateUrls(row: Row): Promise<Array<{ url: string; via: string }>> {
  const out: Array<{ url: string; via: string }> = [];
  const push = (raw: string | undefined, via: string) => {
    const url = absoluteHttpImage(raw, row.source_url ?? 'https://local.invalid/');
    if (!url || isStored(url)) return;
    if (out.some((item) => item.url === url)) return;
    out.push({ url, via });
  };

  // Prefer a fresh resolve from the source (fbcdn hotlinks are usually expired).
  if (row.source_url?.trim()) {
    try {
      const resolved = await resolveRecipeImageUrl(row.source_url);
      push(resolved, 'source');
    } catch (err) {
      console.info('resolve-fail', row.name, err instanceof Error ? err.message : err);
    }
  }

  // Then try the existing hotlink in case it still works.
  if (row.image_url && !isStored(row.image_url)) {
    push(row.image_url, 'hotlink');
  }

  return out;
}

async function store(row: Row, file: { bytes: Uint8Array; mime: string; ext: string }) {
  const path = `${row.household_id}/${row.id}.${file.ext}`;
  const { error: uploadError } = await admin.storage.from(RECIPE_IMAGE_BUCKET).upload(path, file.bytes, {
    contentType: file.mime,
    upsert: true,
  });
  if (uploadError) throw uploadError;
  const { data: pub } = admin.storage.from(RECIPE_IMAGE_BUCKET).getPublicUrl(path);
  const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;
  const { error: updateError } = await admin.from('recipes').update({ image_url: publicUrl }).eq('id', row.id);
  if (updateError) throw updateError;
  return publicUrl;
}

const { data, error } = await admin
  .from('recipes')
  .select('id, name, household_id, source_url, image_url')
  .not('household_id', 'is', null)
  .eq('removed', false)
  .order('name');

if (error) {
  console.error(error.message);
  process.exit(1);
}

let rows = ((data ?? []) as Row[]).filter((row) => !isStored(row.image_url));
if (limit && Number.isFinite(limit) && limit > 0) rows = rows.slice(0, limit);

console.info(
  `[backfill-household-source-images] mode=${apply ? 'apply' : 'dry-run'} candidates=${rows.length}`,
);

let ok = 0;
let failed = 0;

for (const row of rows) {
  if (!apply) {
    console.info('dry', row.name, row.source_url ?? '', row.image_url ? 'has-hotlink' : 'no-image');
    ok += 1;
    continue;
  }

  try {
    const candidates = await candidateUrls(row);
    let stored: string | null = null;
    let via = '';
    for (const candidate of candidates) {
      const file = await downloadWithRetry(candidate.url);
      if (!file) {
        console.info('skip', row.name, candidate.via, 'download-failed');
        continue;
      }
      stored = await store(row, file);
      via = candidate.via;
      break;
    }

    if (stored) {
      ok += 1;
      console.info('ok', via, row.name, stored);
    } else {
      failed += 1;
      console.info('fail', row.name, 'no-image');
    }
  } catch (err) {
    failed += 1;
    console.info('fail', row.name, err instanceof Error ? err.message : String(err));
  }

  await sleep(1_200);
}

console.info(`[backfill-household-source-images] done ok=${ok} failed=${failed}`);
