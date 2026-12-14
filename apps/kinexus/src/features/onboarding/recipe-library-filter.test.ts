import type { Recipe } from '@kinexus/domain';
import { describe, expect, it } from 'vitest';

import { EMPTY_FILTERS, facet, matchesLibraryFilters, timeBucket } from './recipe-library-filter';

const r = (over: Partial<Recipe>): Recipe => ({ id: over.name ?? 'x', name: 'x', householdId: null, ...over });

const curry = r({
  name: 'Green curry',
  cuisines: ['Thai'],
  dietary: ['gluten-free'],
  allergens: ['fish'],
  cookTime: 35,
  mealSlots: ['dinner'],
  ingredients: [{ name: 'coconut milk' }, { name: 'mushrooms' }],
});
const oats = r({ name: 'Overnight oats', cuisine: 'American', cookTime: 5, mealSlots: ['breakfast'], equipment: ['Jar'] });
const none = new Set<string>();

describe('matchesLibraryFilters', () => {
  it('matches ingredient words in search', () => {
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, query: 'mushroom' }, none)).toBe(true);
    expect(matchesLibraryFilters(oats, { ...EMPTY_FILTERS, query: 'mushroom' }, none)).toBe(false);
  });

  it('ORs cuisines and meals, ANDs dietary', () => {
    expect(matchesLibraryFilters(oats, { ...EMPTY_FILTERS, cuisines: ['thai', 'american'] }, none)).toBe(true);
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, meals: ['breakfast'] }, none)).toBe(false);
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, dietary: ['gluten-free', 'vegan'] }, none)).toBe(false);
  });

  it('filters by allergen, equipment, time and visibility', () => {
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, allergens: ['Fish'] }, none)).toBe(true);
    expect(matchesLibraryFilters(oats, { ...EMPTY_FILTERS, equipment: ['jar'] }, none)).toBe(true);
    expect(matchesLibraryFilters(oats, { ...EMPTY_FILTERS, time: ['long'] }, none)).toBe(false);
    const hidden = new Set([curry.id]);
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, visibility: 'hidden' }, hidden)).toBe(true);
    expect(matchesLibraryFilters(curry, { ...EMPTY_FILTERS, visibility: 'kept' }, hidden)).toBe(false);
  });
});

describe('facet / timeBucket', () => {
  it('counts tags case-insensitively', () => {
    const list = [curry, r({ name: 'b', cuisines: ['thai', 'Indian'] })];
    expect(facet(list, (x) => x.cuisines)).toEqual([
      { value: 'Thai', count: 2 },
      { value: 'Indian', count: 1 },
    ]);
  });

  it('buckets cook time', () => {
    expect(timeBucket(oats)).toBe('quick');
    expect(timeBucket(curry)).toBe('medium');
    expect(timeBucket(r({ cookTime: 90 }))).toBe('long');
    expect(timeBucket(r({}))).toBeNull();
  });
});
