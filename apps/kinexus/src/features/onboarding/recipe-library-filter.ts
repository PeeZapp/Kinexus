import type { Recipe } from '@kinexus/domain';

import { matchesFilter, type RecipeMealFilter } from '@/src/features/meals/recipes/filters';

export type TimeBucket = 'quick' | 'medium' | 'long';
export type VisibilityFilter = 'all' | 'kept' | 'hidden';

export type LibraryFilters = {
  query: string;
  meals: RecipeMealFilter[];
  cuisines: string[];
  dietary: string[];
  allergens: string[];
  equipment: string[];
  time: TimeBucket[];
  visibility: VisibilityFilter;
};

export const EMPTY_FILTERS: LibraryFilters = {
  query: '',
  meals: [],
  cuisines: [],
  dietary: [],
  allergens: [],
  equipment: [],
  time: [],
  visibility: 'all',
};

export const MEAL_CHOICES: { id: RecipeMealFilter; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snack' },
  { id: 'dessert', label: 'Dessert' },
];

export const TIME_CHOICES: { id: TimeBucket; label: string }[] = [
  { id: 'quick', label: '≤ 20 min' },
  { id: 'medium', label: '20–45 min' },
  { id: 'long', label: '45+ min' },
];

export function recipeCuisines(recipe: Recipe): string[] {
  const list = recipe.cuisines?.length ? recipe.cuisines : recipe.cuisine ? [recipe.cuisine] : [];
  return list.map((c) => c.trim()).filter(Boolean);
}

/** Dietary tags plus the older `vegetarian` flag. */
export function recipeDiet(recipe: Recipe): string[] {
  const tags = [...(recipe.dietary ?? [])];
  if (recipe.vegetarian && !tags.some((t) => t.trim().toLowerCase() === 'vegetarian')) tags.push('vegetarian');
  return tags;
}

function lower(values: readonly string[] | undefined): string[] {
  return (values ?? []).map((v) => v.trim().toLowerCase()).filter(Boolean);
}

export function timeBucket(recipe: Recipe): TimeBucket | null {
  const t = recipe.cookTime;
  if (t == null || t <= 0) return null;
  if (t <= 20) return 'quick';
  if (t <= 45) return 'medium';
  return 'long';
}

/** Recipes the library step works over: everything live in the household library. */
export function libraryRecipes(recipes: readonly Recipe[]): Recipe[] {
  return recipes.filter((r) => !r.removed);
}

export function isHidden(recipe: Recipe, hiddenIds: ReadonlySet<string>): boolean {
  return hiddenIds.has(recipe.id) || Boolean(recipe.excludedFromAuto);
}

export function matchesLibraryFilters(
  recipe: Recipe,
  filters: LibraryFilters,
  hiddenIds: ReadonlySet<string>,
): boolean {
  const hidden = isHidden(recipe, hiddenIds);
  if (filters.visibility === 'kept' && hidden) return false;
  if (filters.visibility === 'hidden' && !hidden) return false;

  if (filters.meals.length && !filters.meals.some((meal) => matchesFilter(recipe, meal, 'all', new Set(), true))) {
    return false;
  }
  if (filters.cuisines.length) {
    const own = new Set(lower(recipeCuisines(recipe)));
    if (!filters.cuisines.some((c) => own.has(c.toLowerCase()))) return false;
  }
  if (filters.dietary.length) {
    const own = new Set(lower(recipeDiet(recipe)));
    if (!filters.dietary.every((d) => own.has(d.toLowerCase()))) return false;
  }
  if (filters.allergens.length) {
    const own = new Set(lower(recipe.allergens));
    if (!filters.allergens.some((a) => own.has(a.toLowerCase()))) return false;
  }
  if (filters.equipment.length) {
    const own = new Set(lower(recipe.equipment));
    if (!filters.equipment.some((e) => own.has(e.toLowerCase()))) return false;
  }
  if (filters.time.length) {
    const bucket = timeBucket(recipe);
    if (!bucket || !filters.time.includes(bucket)) return false;
  }
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const haystack = [
      recipe.name,
      ...recipeCuisines(recipe),
      ...(recipe.ingredients ?? []).map((i) => i.name),
    ]
      .join('\n')
      .toLowerCase();
    if (!q.split(/\s+/).every((word) => haystack.includes(word))) return false;
  }
  return true;
}

export type Facet = { value: string; count: number };

/** Tag values with counts, most common first. Case-insensitive, first spelling wins. */
export function facet(recipes: readonly Recipe[], pick: (r: Recipe) => readonly string[] | undefined): Facet[] {
  const counts = new Map<string, Facet>();
  for (const recipe of recipes) {
    const seen = new Set<string>();
    for (const raw of pick(recipe) ?? []) {
      const value = raw.trim();
      const key = value.toLowerCase();
      if (!value || seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { value, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function activeFilterCount(filters: LibraryFilters): number {
  return (
    filters.meals.length +
    filters.cuisines.length +
    filters.dietary.length +
    filters.allergens.length +
    filters.equipment.length +
    filters.time.length +
    (filters.query.trim() ? 1 : 0)
  );
}

export function toggleValue<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}
