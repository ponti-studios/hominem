import { describe, expect, it } from 'vitest';

import { duplicateCategories } from './categories';

describe('duplicateCategories', () => {
  it('groups same-named categories and keeps the busiest', () => {
    const groups = duplicateCategories([
      { id: 'a', name: 'Groceries', transactionCount: 1 },
      { id: 'b', name: ' groceries ', transactionCount: 9 },
      { id: 'c', name: 'Dining', transactionCount: 2 },
    ]);

    expect(groups.map(({ keep, extras }) => [keep.id, extras.map((extra) => extra.id)])).toEqual([
      ['b', ['a']],
    ]);
  });

  it('leaves Uncategorized alone', () => {
    expect(
      duplicateCategories([
        { id: 'a', name: 'Uncategorized', transactionCount: 1 },
        { id: 'b', name: 'uncategorized', transactionCount: 1 },
      ]),
    ).toEqual([]);
  });
});
