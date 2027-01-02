import { describe, expect, it } from 'vitest';

import {
  currencyOptions,
  dateToDay,
  dayToDate,
  formatDayHeading,
  formatShortDay,
} from '~/components/finance/finance-format';
import {
  appliedFilters,
  filtersFromParams,
  isGroupedByDay,
  NO_FILTERS,
  toListQuery,
} from '~/components/finance/transaction-filters';
import {
  duplicateCategories,
  flipForBank,
  gapToBank,
  parseAmount,
  suggestCategory,
  toListItems,
} from '~/components/finance/transactions-model';

import { coffee, payroll } from '../../fixtures/finance-ledger';

describe('parseAmount', () => {
  it.each([
    ['12.5', 12.5],
    ['12,50', 12.5],
    ['1,234', 1234],
    ['1,234.56', 1234.56],
    ['1.234,56', 1234.56],
    ['1,234,567', 1234567],
    ['$ 40', 40],
    ['-3.20', -3.2],
    ['−3.20', -3.2],
    ['(5)', -5],
    ['-0', 0],
  ])('reads %s', (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it.each(['', '-', '.', 'abc', '1.2.3'])('rejects %j', (typed) => {
    expect(parseAmount(typed)).toBeNull();
  });
});

describe('matching a balance to the bank', () => {
  it('flips debts, and measures the gap to the cent', () => {
    expect(flipForBank(-200, true)).toBe(200);
    expect(flipForBank(0, true)).toBe(0);
    expect(flipForBank(-200, false)).toBe(-200);
    expect(gapToBank(0.3, 0.1)).toBe(0.2);
    expect(Object.is(gapToBank(1, 1), 0)).toBe(true);
  });
});

describe('toListItems', () => {
  it('opens a group for each day and marks its ends', () => {
    const second = { ...coffee, id: 'tx-9' };
    expect(
      toListItems([coffee, second, payroll], true).map((item) =>
        item.kind === 'day' ? item.day : [item.transaction.id, item.first, item.last],
      ),
    ).toEqual([
      '2026-12-30',
      ['tx-1', true, false],
      ['tx-9', false, true],
      '2026-12-29',
      ['tx-2', true, true],
    ]);
  });

  it('is one group without days when the order is not by date', () => {
    expect(toListItems([coffee, payroll], false)).toMatchObject([
      { first: true, kind: 'row', last: false },
      { first: false, kind: 'row', last: true },
    ]);
  });
});

describe('suggestCategory', () => {
  const categories = [{ id: 'cat-dining', name: 'Dining' }];
  const rules = [{ category: 'dining', merchant: 'TST* Blue-Bottle' }];

  it('matches a merchant past card reader prefixes and punctuation', () => {
    expect(suggestCategory([coffee], rules, categories)?.id).toBe('cat-dining');
  });

  it('needs every transaction to agree, and the category to exist', () => {
    expect(suggestCategory([coffee, payroll], rules, categories)).toBeUndefined();
    expect(suggestCategory([coffee], rules, [])).toBeUndefined();
    expect(suggestCategory([], rules, categories)).toBeUndefined();
  });
});

describe('duplicateCategories', () => {
  it('keeps the most used name and leaves Uncategorized out', () => {
    const named = (name: string, transactionCount: number) => ({ name, transactionCount });
    expect(
      duplicateCategories([
        named('Food', 1),
        named(' food', 3),
        named('Uncategorized', 1),
        named('uncategorized', 2),
        named('Rent', 1),
      ]),
    ).toEqual([{ extras: [named('Food', 1)], keep: named(' food', 3) }]);
  });
});

describe('filters', () => {
  it('sends nothing when nothing is set', () => {
    expect(toListQuery(NO_FILTERS)).toEqual({});
    expect(appliedFilters(NO_FILTERS, [], [])).toEqual([]);
  });

  it('reads links, ignoring values it does not know', () => {
    expect(filtersFromParams({ account: ['a', 'b'], sort: 'x', type: 'income' })).toEqual({
      ...NO_FILTERS,
      accountIds: ['a', 'b'],
      type: 'income',
    });
  });

  it('groups by day only in date order', () => {
    expect(isGroupedByDay({})).toBe(true);
    expect(isGroupedByDay({ search: 'tea' })).toBe(false);
    expect(isGroupedByDay({ search: 'tea', sort: 'oldest' })).toBe(true);
    expect(isGroupedByDay({ sort: 'biggest' })).toBe(false);
  });

  it('names an account even before its details load', () => {
    const filters = { ...NO_FILTERS, accountIds: ['a', 'b'], max: '50' };
    expect(appliedFilters(filters, [{ id: 'a', name: 'Checking' }], [])).toEqual([
      { key: 'account-a', label: 'Checking', remove: { accountIds: ['b'] } },
      { key: 'account-b', label: 'Account', remove: { accountIds: ['a'] } },
      { key: 'max', label: 'Under 50', remove: { max: '' } },
    ]);
  });
});

describe('days', () => {
  const now = new Date(2027, 0, 1, 9);

  it('names recent days, and adds the year only when it differs', () => {
    expect(formatDayHeading('2027-01-01', now)).toBe('Today');
    expect(formatDayHeading('2026-12-31T00:00:00Z', now)).toBe('Yesterday');
    expect(formatDayHeading('2026-12-24', now)).toBe('Dec 24, 2026');
    expect(formatDayHeading('2026-12-24', new Date(2026, 11, 30))).toBe('Thu, Dec 24');
    expect(formatShortDay('2026-12-24', now)).toBe('Dec 24, 2026');
    expect(formatShortDay('2027-02-03', now)).toBe('Feb 3');
    expect(formatDayHeading('soon', now)).toBe('soon');
  });

  it('keeps the calendar day both ways', () => {
    const day = dayToDate('2026-03-01');
    expect(day && dateToDay(day)).toBe('2026-03-01');
    expect(dayToDate('')).toBeNull();
  });
});

it('puts the given currencies first, once', () => {
  const codes = currencyOptions(['XOF', 'USD']).map(({ id }) => id);
  expect(codes.slice(0, 2)).toEqual(['XOF', 'USD']);
  expect(codes.filter((code) => code === 'USD')).toHaveLength(1);
});
