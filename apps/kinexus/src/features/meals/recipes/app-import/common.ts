import type { Ingredient, Recipe } from '@kinexus/domain';

type RecipeMethodStep = NonNullable<Recipe['method']>[number];

export type RecipeApp = 'paprika' | 'mela' | 'recipekeeper' | 'copymethat' | 'plantoeat';

export type ImportImage =
  | { kind: 'bytes'; data: Uint8Array; mime: string }
  | { kind: 'url'; url: string };

export type ImportedRecipe = {
  /** Stable key within one import batch. */
  key: string;
  app: RecipeApp;
  draft: Omit<Recipe, 'id' | 'householdId'>;
  image?: ImportImage;
};

export const APP_LABELS: Record<RecipeApp, string> = {
  paprika: 'Paprika',
  mela: 'Mela',
  recipekeeper: 'Recipe Keeper',
  copymethat: 'Copy Me That',
  plantoeat: 'Plan to Eat',
};

const UNICODE_FRACTIONS = '¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚';
const UNITS = [
  'cups?',
  'c',
  'tablespoons?',
  'tbsps?',
  'tbs',
  'tb',
  'teaspoons?',
  'tsps?',
  'grams?',
  'g',
  'kilograms?',
  'kgs?',
  'millilitres?',
  'milliliters?',
  'ml',
  'litres?',
  'liters?',
  'l',
  'ounces?',
  'oz',
  'pounds?',
  'lbs?',
  'pinch(?:es)?',
  'dash(?:es)?',
  'cloves?',
  'cans?',
  'tins?',
  'packets?',
  'pkts?',
  'bunch(?:es)?',
  'handfuls?',
  'slices?',
  'sticks?',
  'sprigs?',
  'pieces?',
  'pcs?',
  'quarts?',
  'qt',
  'pints?',
  'pt',
];

const QTY = `(?:\\d+(?:[.,]\\d+)?(?:\\s+\\d+\\/\\d+)?|\\d+\\/\\d+|[${UNICODE_FRACTIONS}]|\\d+\\s*[${UNICODE_FRACTIONS}])`;
const LINE_RE = new RegExp(
  `^\\s*(${QTY}(?:\\s*(?:-|–|to)\\s*${QTY})?)\\s*(?:(${UNITS.join('|')})\\.?\\b)?\\s*(?:of\\s+)?(.*)$`,
  'i',
);

/** "2 1/2 cups plain flour" → { amount: "2 1/2 cups", name: "plain flour" }. */
export function splitIngredientLine(line: string): { amount?: string; name: string } {
  const text = cleanLine(line);
  const match = LINE_RE.exec(text);
  if (!match || !match[3]?.trim()) return { name: text };
  const amount = [match[1], match[2]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return { amount, name: match[3].trim() };
}

export function cleanLine(line: string): string {
  return line
    .replace(/ /g, ' ')
    .replace(/^[\s•\-*▢☐]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ingredient block → ingredients. Lines starting with "#" (Mela) or ending with ":" and
 * holding no amount become the section for the lines after them.
 */
export function ingredientsFromLines(lines: readonly string[]): Ingredient[] {
  const out: Ingredient[] = [];
  let section: string | null = null;
  for (const raw of lines) {
    const line = cleanLine(raw);
    if (!line) continue;
    const header = line.startsWith('#')
      ? line.replace(/^#+\s*/, '')
      : /:$/.test(line) && !/^\d/.test(line) && line.length <= 60
        ? line.replace(/:$/, '')
        : null;
    if (header != null) {
      section = header.trim() || null;
      continue;
    }
    const { amount, name } = splitIngredientLine(line);
    out.push({ name, ...(amount ? { amount } : {}), ...(section ? { section } : {}) });
  }
  return out;
}

export function ingredientsFromText(text: string | null | undefined): Ingredient[] {
  return ingredientsFromLines((text ?? '').split(/\r?\n/));
}

/** Directions text → steps. Blank lines or numbered lines split steps; "# Heading" sets a section. */
export function methodFromText(text: string | null | undefined): RecipeMethodStep[] {
  const raw = (text ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw) return [];
  const lines = raw.split('\n');
  const paragraphs = raw.includes('\n\n') ? raw.split(/\n\s*\n/) : lines;
  const steps: RecipeMethodStep[] = [];
  let section: string | null = null;
  for (const para of paragraphs) {
    const line = para.replace(/\s*\n\s*/g, ' ').replace(/ /g, ' ').trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      section = line.replace(/^#+\s*/, '') || null;
      continue;
    }
    const textOnly = line.replace(/^(?:step\s*)?\d+[.):]\s*/i, '').trim();
    if (!textOnly) continue;
    steps.push(section ? { text: textOnly, section } : textOnly);
  }
  return steps;
}

/** "1 hr 30 mins", "PT1H30M", "45", "1:15" → minutes. */
export function parseMinutes(value: unknown): number | undefined {
  if (typeof value === 'number') return value > 0 ? Math.round(value) : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim().toLowerCase();
  if (!text) return undefined;
  const iso = /^p(?:(\d+)d)?(?:t(?:(\d+)h)?(?:(\d+)m)?(?:[\d.]+s)?)?$/i.exec(text);
  if (iso) {
    const mins = Number(iso[1] ?? 0) * 1440 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
    return mins > 0 ? mins : undefined;
  }
  const clock = /^(\d+):(\d{2})$/.exec(text);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) || undefined;
  const hours = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/.exec(text);
  const mins = /(\d+)\s*(?:m|min|mins|minute|minutes)\b/.exec(text);
  if (hours || mins) {
    const total = Math.round(Number(hours?.[1] ?? 0) * 60 + Number(mins?.[1] ?? 0));
    return total > 0 ? total : undefined;
  }
  const bare = /^(\d+)$/.exec(text);
  return bare && Number(bare[1]) > 0 ? Number(bare[1]) : undefined;
}

export function totalMinutes(...parts: (number | undefined)[]): number | undefined {
  const sum = parts.reduce<number>((acc, n) => acc + (n ?? 0), 0);
  return sum > 0 ? sum : undefined;
}

/** "Serves 4", "4-6 servings", "Makes 12" → first number. */
export function parseServings(value: unknown): number | undefined {
  if (typeof value === 'number') return value > 0 ? Math.round(value) : undefined;
  if (typeof value !== 'string') return undefined;
  const m = /(\d+)/.exec(value);
  const n = m ? Number(m[1]) : NaN;
  return n > 0 && n < 200 ? n : undefined;
}

export function splitTags(...values: (string | string[] | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    const list = Array.isArray(value) ? value : (value ?? '').split(/[,;^|]/);
    for (const item of list) {
      const tag = item.trim();
      if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    }
  }
  return out;
}

export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function joinNotes(...parts: (string | null | undefined)[]): string | undefined {
  const text = parts
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
  return text || undefined;
}

export function normaliseRecipeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Base draft every parser fills in. Imported recipes start as dinner-agnostic household recipes. */
export function baseDraft(name: string): Omit<Recipe, 'id' | 'householdId'> {
  return { name: name.trim().slice(0, 200), ingredients: [], method: [] };
}

/** Minimal RFC 4180 CSV reader: quoted cells, escaped quotes, newlines inside cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function base64ToBytes(value: string): Uint8Array {
  const clean = value.replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

export function imageMimeFor(bytes: Uint8Array, nameHint = ''): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) return 'image/webp';
  if (/\.png$/i.test(nameHint)) return 'image/png';
  if (/\.webp$/i.test(nameHint)) return 'image/webp';
  return 'image/jpeg';
}
