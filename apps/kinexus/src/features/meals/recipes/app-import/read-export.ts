import { gunzipSync, strFromU8, unzipSync } from 'fflate';

import type { ImportedRecipe, RecipeApp } from './common';
import {
  fromCopyMeThatHtml,
  fromMela,
  fromPaprika,
  fromPlanToEatCsv,
  fromPlanToEatText,
  fromRecipeKeeperHtml,
} from './formats';

export type ExportReadResult = { app: RecipeApp | null; recipes: ImportedRecipe[]; skipped: number };

function isZip(bytes: Uint8Array) {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}
function isGzip(bytes: Uint8Array) {
  return bytes[0] === 0x1f && bytes[1] === 0x8b;
}

function jsonFrom(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const raw = strFromU8(isGzip(bytes) ? gunzipSync(bytes) : bytes).trim();
    if (!raw.startsWith('{')) return null;
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseHtml(html: string): Document {
  if (typeof DOMParser === 'undefined') {
    throw new Error('Open Kinexus in a browser to import this file');
  }
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Finds an image inside the export zip by the path an HTML export points at. */
function imageLookup(files: Record<string, Uint8Array>) {
  const byBase = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(files)) {
    byBase.set(path.toLowerCase(), data);
    byBase.set(path.split('/').pop()!.toLowerCase(), data);
  }
  return (src: string) => {
    const clean = decodeURIComponent(src).replace(/^\.?\//, '').toLowerCase();
    return byBase.get(clean) ?? byBase.get(clean.split('/').pop()!);
  };
}

function fromHtmlText(html: string, files: Record<string, Uint8Array>): ExportReadResult {
  const doc = parseHtml(html);
  const lookup = imageLookup(files);
  if (doc.querySelector('.recipe-details')) {
    return { app: 'recipekeeper', recipes: fromRecipeKeeperHtml(doc, lookup), skipped: 0 };
  }
  if (doc.querySelector('div.recipe #name')) {
    return { app: 'copymethat', recipes: fromCopyMeThatHtml(doc, lookup), skipped: 0 };
  }
  return { app: null, recipes: [], skipped: 0 };
}

/** Read any supported export: .paprikarecipes/.paprikarecipe, .melarecipes/.melarecipe, Recipe Keeper or Copy Me That .zip/.html, Plan to Eat .csv/.txt. */
export function readRecipeExport(fileName: string, bytes: Uint8Array): ExportReadResult {
  const name = fileName.toLowerCase();

  if (isZip(bytes)) {
    const files = unzipSync(bytes);
    const entries = Object.entries(files).filter(([path]) => !path.startsWith('__MACOSX/') && !path.endsWith('/'));

    const paprika = entries.filter(([p]) => p.toLowerCase().endsWith('.paprikarecipe'));
    if (paprika.length || name.endsWith('.paprikarecipes')) {
      return collect('paprika', paprika.map(([, d]) => d), fromPaprika);
    }
    const mela = entries.filter(([p]) => p.toLowerCase().endsWith('.melarecipe'));
    if (mela.length || name.endsWith('.melarecipes')) {
      return collect('mela', mela.map(([, d]) => d), fromMela);
    }
    // Recipe Keeper sometimes nests the export zip inside the download zip.
    const nested = entries.find(([p]) => p.toLowerCase().endsWith('.zip'));
    const html = entries.find(([p]) => /(^|\/)recipes\.html?$/i.test(p)) ?? entries.find(([p]) => /\.html?$/i.test(p));
    if (html) return fromHtmlText(strFromU8(html[1]), files);
    if (nested) return readRecipeExport(nested[0], nested[1]);
    const csv = entries.find(([p]) => p.toLowerCase().endsWith('.csv'));
    if (csv) return { app: 'plantoeat', recipes: fromPlanToEatCsv(strFromU8(csv[1])), skipped: 0 };
    return { app: null, recipes: [], skipped: 0 };
  }

  if (name.endsWith('.paprikarecipe') || isGzip(bytes)) return collect('paprika', [bytes], fromPaprika);

  const textContent = strFromU8(bytes);
  if (name.endsWith('.melarecipe') || (textContent.trim().startsWith('{') && textContent.includes('"title"'))) {
    return collect('mela', [bytes], fromMela);
  }
  if (name.endsWith('.html') || name.endsWith('.htm') || /<html|<div/i.test(textContent.slice(0, 2000))) {
    return fromHtmlText(textContent, {});
  }
  if (name.endsWith('.csv')) return { app: 'plantoeat', recipes: fromPlanToEatCsv(textContent), skipped: 0 };
  if (/^\s*title:/im.test(textContent)) return { app: 'plantoeat', recipes: fromPlanToEatText(textContent), skipped: 0 };
  return { app: null, recipes: [], skipped: 0 };
}

function collect(
  app: RecipeApp,
  blobs: Uint8Array[],
  parse: (json: Record<string, unknown>) => ImportedRecipe | null,
): ExportReadResult {
  const recipes: ImportedRecipe[] = [];
  let skipped = 0;
  for (const blob of blobs) {
    const json = jsonFrom(blob);
    const recipe = json ? parse(json) : null;
    if (recipe) recipes.push(recipe);
    else skipped += 1;
  }
  return { app, recipes, skipped };
}
