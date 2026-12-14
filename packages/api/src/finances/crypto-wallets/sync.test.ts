import { describe, expect, it } from 'vitest';

import { usdUnitPrice } from './sync.js';

describe('usdUnitPrice', () => {
  it('keeps sub-cent token prices', () => {
    expect(usdUnitPrice(0.0123, 'USD')).toBe(0.0123);
    expect(usdUnitPrice(0.00001234, 'AUD')).toBeGreaterThan(0);
  });

  it('converts major coins', () => {
    expect(usdUnitPrice(100, 'USD')).toBe(100);
    expect(usdUnitPrice(100, 'AUD')).toBeGreaterThan(100);
  });
});
