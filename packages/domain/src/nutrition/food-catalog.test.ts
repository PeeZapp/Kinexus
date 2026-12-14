import { describe, expect, it } from 'vitest';

import {
  findFoodForIngredient,
  scaleFoodServing,
  searchFoodCatalog,
} from './food-catalog';

describe('searchFoodCatalog', () => {
  it('returns starters when query is empty', () => {
    const rows = searchFoodCatalog('');
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.some((r) => r.id === 'chicken-breast')).toBe(true);
  });

  it('ranks exact and prefix name matches', () => {
    const rows = searchFoodCatalog('chicken');
    expect(rows[0]?.name.toLowerCase()).toContain('chicken');
    expect(rows.some((r) => r.id === 'chicken-breast')).toBe(true);
  });

  it('matches aliases', () => {
    const rows = searchFoodCatalog('mince');
    expect(rows.some((r) => r.id === 'beef-mince')).toBe(true);
  });
});

describe('scaleFoodServing', () => {
  it('scales grams from base 100g', () => {
    const entry = searchFoodCatalog('cheddar')[0]!;
    const half = scaleFoodServing(entry, 50, 'g');
    const full = scaleFoodServing(entry, 100, 'g');
    expect(full.calories).toBeCloseTo(entry.calories, 5);
    expect(half.calories).toBeCloseTo(entry.calories / 2, 5);
    expect(half.protein).toBeCloseTo(entry.protein / 2, 5);
  });

  it('scales each servings', () => {
    const egg = findFoodForIngredient('egg')!;
    const two = scaleFoodServing(egg, 2, 'each');
    expect(two.calories).toBeCloseTo(egg.calories * 2, 5);
  });
});

describe('findFoodForIngredient', () => {
  it('prefers refined chicken cuts', () => {
    const thigh = findFoodForIngredient('chicken thigh');
    expect(thigh?.id).toBe('chicken-thigh');
    const breast = findFoodForIngredient('chicken breast');
    expect(breast?.id).toBe('chicken-breast');
  });
});
