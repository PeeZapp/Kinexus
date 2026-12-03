import { describe, expect, it } from 'vitest';

import { normalizeShoppingListRows } from './read-shopping-list.js';

describe('normalizeShoppingListRows', () => {
  it('keeps names and amounts, trimming bullets and whitespace', () => {
    expect(
      normalizeShoppingListRows({
        items: [
          { name: '• Bananas ', amount: '6' },
          { name: '- Full cream  milk', amount: '2L' },
          { name: 'Bread', amount: '' },
        ],
      }),
    ).toEqual({
      items: [
        { name: 'Bananas', amount: '6' },
        { name: 'Full cream milk', amount: '2L' },
        { name: 'Bread', amount: null },
      ],
      skipped: 0,
    });
  });

  it('drops headings, blanks, junk rows and duplicates', () => {
    const result = normalizeShoppingListRows({
      items: [{ name: 'Shopping list' }, { name: '' }, 42, { name: 'eggs' }, { name: 'Eggs', amount: '12' }],
    });
    expect(result.items).toEqual([{ name: 'eggs', amount: null }]);
    expect(result.skipped).toBe(4);
  });

  it('accepts a bare array of strings', () => {
    expect(normalizeShoppingListRows(['Apples', 'Rice']).items.map((item) => item.name)).toEqual(['Apples', 'Rice']);
  });

  it('returns nothing for unusable input', () => {
    expect(normalizeShoppingListRows(null)).toEqual({ items: [], skipped: 0 });
  });
});
