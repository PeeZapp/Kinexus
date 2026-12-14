import { describe, expect, it } from 'vitest';

import { macrosFromOffNutriments, normalizeBarcode, parseServingGrams } from './barcode.js';

describe('normalizeBarcode', () => {
  it('strips non-digits and validates length', () => {
    expect(normalizeBarcode('930 065 701 784 2')).toBe('9300657017842');
    expect(normalizeBarcode('123')).toBeNull();
    expect(normalizeBarcode('abc')).toBeNull();
  });
});

describe('macrosFromOffNutriments', () => {
  it('reads per-100g macros', () => {
    expect(
      macrosFromOffNutriments({
        'energy-kcal_100g': 250,
        proteins_100g: 10,
        carbohydrates_100g: 30,
        fat_100g: 8,
      }),
    ).toEqual({
      calories100g: 250,
      protein100g: 10,
      carbs100g: 30,
      fat100g: 8,
    });
  });

  it('converts kJ when kcal missing', () => {
    const macros = macrosFromOffNutriments({
      'energy-kj_100g': 418.4,
      proteins_100g: 5,
      carbohydrates_100g: 0,
      fat_100g: 0,
    });
    expect(macros?.calories100g).toBe(100);
  });
});

describe('parseServingGrams', () => {
  it('parses serving labels', () => {
    expect(parseServingGrams('30 g', null)).toBe(30);
    expect(parseServingGrams(null, 45)).toBe(45);
  });
});
