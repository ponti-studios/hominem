import { describe, expect, it } from 'vitest';

import { pairDirection, shortDate, unlinkedFirst } from './transfers';

const out = { accountName: 'Checking', amount: -500, postedOn: '2026-12-03' };
const into = { accountName: 'Savings', amount: 500, postedOn: '2026-12-04' };

describe('transfer pairs', () => {
  it('reads direction from the signs, whichever leg came first', () => {
    expect(pairDirection({ first: out, second: into })).toEqual({ from: out, to: into });
    expect(pairDirection({ first: into, second: out })).toEqual({ from: out, to: into });
  });

  it('writes a short calendar date', () => {
    expect(shortDate('2026-12-03')).toBe('Dec 3');
    expect(shortDate('nonsense')).toBe('nonsense');
  });

  it('puts unlinked pairs first and keeps their order', () => {
    const pairs = [
      { id: 'a', linked: true },
      { id: 'b', linked: false },
      { id: 'c', linked: true },
      { id: 'd', linked: false },
    ];
    expect(unlinkedFirst(pairs).map((pair) => pair.id)).toEqual(['b', 'd', 'a', 'c']);
  });
});
