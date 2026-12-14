import { CUISINE_SUGGESTIONS, type MealSlotKey } from '@kinexus/domain';

import {
  base64ToBytes,
  baseDraft,
  imageMimeFor,
  ingredientsFromLines,
  ingredientsFromText,
  isHttpUrl,
  joinNotes,
  methodFromText,
  parseCsv,
  parseMinutes,
  parseServings,
  splitTags,
  totalMinutes,
  type ImportedRecipe,
  type RecipeApp,
} from './common';

const MEAL_WORDS: [RegExp, MealSlotKey][] = [
  [/\bbreakfast|brunch\b/i, 'breakfast'],
  [/\blunch\b/i, 'lunch'],
  [/\bdinner|mains?\b|main course|entr[eé]e/i, 'dinner'],
  [/\bdesserts?|sweets?\b/i, 'dessert'],
  [/\bsnacks?\b/i, 'afternoon_snack'],
];

const CUISINES = new Map(CUISINE_SUGGESTIONS.map((c) => [c.toLowerCase(), c]));

/** App categories/tags → meal slots and cuisines the library understands. */
export function classifyTags(tags: readonly string[]): { mealSlots?: MealSlotKey[]; cuisines?: string[] } {
  const slots = new Set<MealSlotKey>();
  const cuisines: string[] = [];
  for (const tag of tags) {
    for (const [re, slot] of MEAL_WORDS) if (re.test(tag)) slots.add(slot);
    const cuisine = CUISINES.get(tag.trim().toLowerCase());
    if (cuisine && !cuisines.includes(cuisine)) cuisines.push(cuisine);
  }
  return {
    ...(slots.size ? { mealSlots: [...slots] } : {}),
    ...(cuisines.length ? { cuisines, cuisine: cuisines[0] } : {}),
  };
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

let seq = 0;
function key(app: RecipeApp, name: string) {
  seq += 1;
  return `${app}-${seq}-${name.slice(0, 24)}`;
}

/* ------------------------------ Paprika ------------------------------ */

/** One decoded .paprikarecipe (gzipped JSON) object. */
export function fromPaprika(json: Record<string, unknown>): ImportedRecipe | null {
  const name = str(json.name);
  if (!name) return null;
  const prep = parseMinutes(json.prep_time);
  const cook = parseMinutes(json.cook_time);
  const tags = splitTags(Array.isArray(json.categories) ? (json.categories as string[]) : []);
  const sourceUrl = isHttpUrl(json.source_url) ? str(json.source_url) : undefined;
  const photo = str(json.photo_data);
  return {
    key: key('paprika', name),
    app: 'paprika',
    draft: {
      ...baseDraft(name),
      ingredients: ingredientsFromText(str(json.ingredients)),
      method: methodFromText(str(json.directions)),
      servings: parseServings(json.servings),
      cookTime: parseMinutes(json.total_time) ?? totalMinutes(prep, cook),
      ...(sourceUrl ? { sourceUrl } : {}),
      notes: joinNotes(str(json.description), str(json.notes), str(json.nutritional_info) && `Nutrition: ${str(json.nutritional_info)}`, !sourceUrl && str(json.source) ? `Source: ${str(json.source)}` : ''),
      ...classifyTags(tags),
    },
    image: photo
      ? { kind: 'bytes', data: base64ToBytes(photo), mime: 'image/jpeg' }
      : isHttpUrl(json.image_url)
        ? { kind: 'url', url: str(json.image_url) }
        : undefined,
  };
}

/* -------------------------------- Mela -------------------------------- */

export function fromMela(json: Record<string, unknown>): ImportedRecipe | null {
  const name = str(json.title);
  if (!name) return null;
  const tags = splitTags(Array.isArray(json.categories) ? (json.categories as string[]) : []);
  const link = str(json.link);
  const images = Array.isArray(json.images) ? (json.images as unknown[]).filter((i): i is string => typeof i === 'string' && i.length > 0) : [];
  const first = images[0];
  return {
    key: key('mela', name),
    app: 'mela',
    draft: {
      ...baseDraft(name),
      ingredients: ingredientsFromText(str(json.ingredients)),
      method: methodFromText(str(json.instructions)),
      servings: parseServings(json.yield),
      cookTime: parseMinutes(json.totalTime) ?? totalMinutes(parseMinutes(json.prepTime), parseMinutes(json.cookTime)),
      ...(isHttpUrl(link) ? { sourceUrl: link } : {}),
      notes: joinNotes(str(json.text), str(json.notes), str(json.nutrition) && `Nutrition: ${str(json.nutrition)}`, link && !isHttpUrl(link) ? `Source: ${link}` : ''),
      ...classifyTags(tags),
    },
    image: first
      ? isHttpUrl(first)
        ? { kind: 'url', url: first }
        : (() => {
            const data = base64ToBytes(first);
            return { kind: 'bytes' as const, data, mime: imageMimeFor(data) };
          })()
      : undefined,
  };
}

/* ----------------------------- Plan to Eat ----------------------------- */

function headerKey(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

/** Plan to Eat .csv export: one row per recipe; ingredients/directions are line-separated inside a cell. */
export function fromPlanToEatCsv(text: string): ImportedRecipe[] {
  const rows = parseCsv(text);
  const header = rows.shift()?.map(headerKey) ?? [];
  const col = (row: string[], name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? (row[i] ?? '').trim() : '';
  };
  const out: ImportedRecipe[] = [];
  for (const row of rows) {
    const name = col(row, 'title');
    if (!name) continue;
    const tags = splitTags(col(row, 'course'), col(row, 'cuisine'), col(row, 'tags'));
    const url = col(row, 'url') || col(row, 'source');
    const photo = col(row, 'photourl');
    const calories = parseServings(col(row, 'calories'));
    const protein = parseServings(col(row, 'protein'));
    out.push({
      key: key('plantoeat', name),
      app: 'plantoeat',
      draft: {
        ...baseDraft(name),
        ingredients: ingredientsFromText(col(row, 'ingredients')),
        method: methodFromText(col(row, 'directions')),
        servings: parseServings(col(row, 'servings')) ?? parseServings(col(row, 'yield')),
        cookTime: parseMinutes(col(row, 'totaltime')) ?? totalMinutes(parseMinutes(col(row, 'preptime')), parseMinutes(col(row, 'cooktime'))),
        ...(isHttpUrl(url) ? { sourceUrl: url } : {}),
        notes: joinNotes(col(row, 'description'), col(row, 'notes')),
        ...(calories ? { calories } : {}),
        ...(protein ? { protein } : {}),
        ...classifyTags(tags),
      },
      image: isHttpUrl(photo) ? { kind: 'url', url: photo } : undefined,
    });
  }
  return out;
}

/** Plan to Eat .txt export: "Title:", "Ingredients:", "Directions:" blocks split by "-----" lines. */
export function fromPlanToEatText(text: string): ImportedRecipe[] {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n-{10,}\s*\n?/);
  const out: ImportedRecipe[] = [];
  for (const block of blocks) {
    const fields: Record<string, string> = {};
    const ingredients: string[] = [];
    const directions: string[] = [];
    let mode: 'none' | 'ing' | 'dir' = 'none';
    for (const line of block.split('\n')) {
      const label = /^([A-Za-z ]{2,20}):\s*(.*)$/.exec(line);
      const known = label && headerKey(label[1]);
      if (known === 'ingredients') {
        mode = 'ing';
        if (label![2]) ingredients.push(label![2]);
        continue;
      }
      if (known === 'directions') {
        mode = 'dir';
        if (label![2]) directions.push(label![2]);
        continue;
      }
      if (label && known && mode === 'none') {
        fields[known] = label[2].trim();
        continue;
      }
      if (mode === 'ing') ingredients.push(line);
      else if (mode === 'dir') directions.push(line);
    }
    const name = (fields.title ?? '').replace(/"/g, '').trim();
    if (!name) continue;
    const url = fields.source || fields.url || '';
    const photo = fields.photourl ?? '';
    out.push({
      key: key('plantoeat', name),
      app: 'plantoeat',
      draft: {
        ...baseDraft(name),
        ingredients: ingredientsFromLines(ingredients),
        method: methodFromText(directions.join('\n')),
        servings: parseServings(fields.serves ?? fields.servings),
        cookTime: totalMinutes(parseMinutes(fields.preptime), parseMinutes(fields.cooktime)),
        ...(isHttpUrl(url) ? { sourceUrl: url } : {}),
        notes: joinNotes(fields.description),
        ...classifyTags(splitTags(fields.tags, fields.course, fields.cuisine)),
      },
      image: isHttpUrl(photo) ? { kind: 'url', url: photo } : undefined,
    });
  }
  return out;
}

/* --------------------- HTML exports (Recipe Keeper, CMT) --------------------- */

type ImageLookup = (src: string) => Uint8Array | undefined;

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function timeFrom(root: Element, prop: string): number | undefined {
  const el = root.querySelector(`[itemprop="${prop}"], [meta="${prop}"]`);
  if (!el) return undefined;
  return parseMinutes(el.getAttribute('content') ?? '') ?? parseMinutes(text(el));
}

function imageFrom(src: string | null | undefined, lookup: ImageLookup) {
  if (!src) return undefined;
  if (isHttpUrl(src)) return { kind: 'url' as const, url: src };
  const data = lookup(src);
  return data ? { kind: 'bytes' as const, data, mime: imageMimeFor(data, src) } : undefined;
}

/** Recipe Keeper recipes.html: one div.recipe-details per recipe, schema.org itemprops. */
export function fromRecipeKeeperHtml(doc: Document, lookup: ImageLookup): ImportedRecipe[] {
  const out: ImportedRecipe[] = [];
  doc.querySelectorAll('.recipe-details').forEach((root) => {
    const name = text(root.querySelector('[itemprop="name"]'));
    if (!name) return;
    const tags = splitTags(
      [...root.querySelectorAll('[itemprop="recipeCourse"]')].map(text),
      [...root.querySelectorAll('[itemprop="recipeCategory"]')].map((el) => el.getAttribute('content') ?? text(el)),
    );
    const paras = (prop: string) => [...root.querySelectorAll(`[itemprop="${prop}"] p`)].map(text).filter(Boolean);
    const source = text(root.querySelector('[itemprop="recipeSource"]'));
    const ingredientLines = paras('recipeIngredients');
    out.push({
      key: key('recipekeeper', name),
      app: 'recipekeeper',
      draft: {
        ...baseDraft(name),
        ingredients: ingredientsFromLines(ingredientLines.length ? ingredientLines : text(root.querySelector('[itemprop="recipeIngredients"]')).split('\n')),
        method: methodFromText(paras('recipeDirections').join('\n')),
        servings: parseServings(text(root.querySelector('[itemprop="recipeYield"]'))),
        cookTime: totalMinutes(timeFrom(root, 'prepTime'), timeFrom(root, 'cookTime')),
        ...(isHttpUrl(source) ? { sourceUrl: source } : {}),
        notes: joinNotes(paras('recipeNotes').join('\n'), source && !isHttpUrl(source) ? `Source: ${source}` : ''),
        ...classifyTags(tags),
      },
      image: imageFrom(root.querySelector('img.recipe-photo')?.getAttribute('src'), lookup),
    });
  });
  return out;
}

/** Copy Me That recipes.html: one div.recipe per recipe with id'd parts. */
export function fromCopyMeThatHtml(doc: Document, lookup: ImageLookup): ImportedRecipe[] {
  const out: ImportedRecipe[] = [];
  doc.querySelectorAll('div.recipe').forEach((root) => {
    const name = text(root.querySelector('#name'));
    if (!name) return;
    const ingredientLines: string[] = [];
    root.querySelectorAll('#recipeIngredients > *').forEach((li) => {
      if (li.classList.contains('recipeIngredient_spacer')) return;
      if (li.classList.contains('recipeIngredient_note')) return;
      const line = text(li);
      if (!line) return;
      ingredientLines.push(li.classList.contains('recipeIngredient_subheader') ? `# ${line}` : line);
    });
    const methodLines: string[] = [];
    root.querySelectorAll('#recipeInstructions > *').forEach((li) => {
      const line = text(li);
      if (!line) return;
      methodLines.push(li.classList.contains('instruction_subheader') ? `# ${line}` : line);
    });
    const link = root.querySelector('#original_link');
    const url = link?.getAttribute('href') || text(link);
    out.push({
      key: key('copymethat', name),
      app: 'copymethat',
      draft: {
        ...baseDraft(name),
        ingredients: ingredientsFromLines(ingredientLines),
        method: methodFromText(methodLines.join('\n')),
        servings: parseServings(text(root.querySelector('#recipeYield'))),
        cookTime: totalMinutes(timeFrom(root, 'prepTime'), timeFrom(root, 'cookTime')),
        ...(isHttpUrl(url) ? { sourceUrl: url } : {}),
        notes: joinNotes(text(root.querySelector('#description')), [...root.querySelectorAll('.recipeNote')].map(text).join('\n')),
        ...classifyTags(splitTags([...root.querySelectorAll('.recipeCategory')].map(text))),
      },
      image: imageFrom(root.querySelector('img.recipeImage')?.getAttribute('src'), lookup),
    });
  });
  return out;
}
