import { describe, expect, it } from 'vitest';

import {
  amountsToRestore,
  canonical,
  describeIngredients,
  nextQuantity,
  stockAmount,
} from './kitchen.rules';

describe('kitchen rules', () => {
  it('allows fractions only for packs, and zero only when counting', () => {
    expect(stockAmount(1.25, 'packs', false)).toBe(1.25);
    expect(() => stockAmount(1.25, 'g', false)).toThrow();
    expect(stockAmount(0, 'g', true)).toBe(0);
    expect(() => stockAmount(0, 'g', false)).toThrow();
  });

  it('adds on restock, replaces on count, and refuses an impossible total', () => {
    expect(nextQuantity('restock', 2, 3)).toBe(5);
    expect(nextQuantity('count', 2, 3)).toBe(3);
    expect(() => nextQuantity('restock', 1_000_000_000, 1)).toThrow('Quantity is too large.');
  });

  it('treats the same request with reordered keys as the same request', () => {
    expect(canonical({ kind: 'undo', meal: 'a' })).toBe(canonical({ meal: 'a', kind: 'undo' }));
  });

  it('describes ingredients and totals what an undone meal gives back', () => {
    expect(
      describeIngredients([
        { amount: '200.000', unit: 'g', itemName: 'Rice' },
        { amount: null, unit: null, itemName: 'Salt' },
      ]),
    ).toBe('200 g Rice, Salt');
    expect(
      amountsToRestore([
        { stockId: '1', amount: '2' },
        { stockId: '1', amount: '3' },
        { stockId: null, amount: '4' },
      ]),
    ).toEqual(new Map([['1', 5]]));
  });
});
