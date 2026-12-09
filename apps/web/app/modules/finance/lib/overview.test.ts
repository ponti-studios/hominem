import { describe, expect, it } from 'vitest';

import {
  buildSpendingPace,
  formatDayHeading,
  groupAccounts,
  groupByDay,
  totalsByCurrency,
} from './overview';

describe('buildSpendingPace', () => {
  it('compares this month with the same day of last month', () => {
    const pace = buildSpendingPace(
      new Date(2026, 11, 5),
      [
        { date: '2026-12-01', expenses: 10 },
        { date: '2026-12-04', expenses: 5 },
      ],
      [
        { date: '2026-11-02', expenses: 20 },
        { date: '2026-11-20', expenses: 100 },
      ],
    );

    expect(pace.spent).toBe(15);
    expect(pace.previousSpent).toBe(20);
    expect(pace.points).toHaveLength(31);
    expect(pace.points[4]).toEqual({ day: 5, current: 15, previous: 20 });
    expect(pace.points[5]).toEqual({ day: 6, current: null, previous: 20 });
    expect(pace.points[30]).toEqual({ day: 31, current: null, previous: null });
  });

  it('compares the 31st with the whole of a shorter month', () => {
    const pace = buildSpendingPace(
      new Date(2026, 11, 31),
      [],
      [{ date: '2026-11-30', expenses: 7 }],
    );

    expect(pace.previousSpent).toBe(7);
  });
});

describe('groupAccounts', () => {
  it('groups by kind in a fixed order and never mixes currencies', () => {
    const groups = groupAccounts([
      { accountType: 'loan', currencyCode: 'USD', balanceCents: -500 },
      { accountType: 'checking', currencyCode: 'USD', balanceCents: 100 },
      { accountType: 'depository', currencyCode: 'GBP', balanceCents: 200 },
      { accountType: 'savings', currencyCode: 'USD', balanceCents: 50 },
      { accountType: 'mystery', currencyCode: 'USD', balanceCents: 1 },
    ]);

    expect(groups.map((group) => group.label)).toEqual(['Cash', 'Loans', 'Other']);
    expect(groups[0]?.totals).toEqual([
      { currencyCode: 'USD', cents: 150 },
      { currencyCode: 'GBP', cents: 200 },
    ]);
  });
});

describe('groupByDay', () => {
  it('keeps the list order and starts a group at each new day', () => {
    const groups = groupByDay([
      { postedOn: '2026-12-05', id: 1 },
      { postedOn: '2026-12-05', id: 2 },
      { postedOn: '2026-12-03', id: 3 },
    ]);

    expect(groups.map((group) => [group.date, group.rows.length])).toEqual([
      ['2026-12-05', 2],
      ['2026-12-03', 1],
    ]);
    expect(formatDayHeading('2026-12-03')).toBe('Thu, Dec 3, 2026');
  });
});

describe('totalsByCurrency', () => {
  it('leads with the currency most accounts use', () => {
    const account = (currencyCode: string, balanceCents: number) => ({
      accountType: 'checking',
      currencyCode,
      balanceCents,
    });

    expect(
      totalsByCurrency([account('EUR', -100), account('USD', 500), account('USD', 200)]),
    ).toEqual([
      { currencyCode: 'USD', cents: 700 },
      { currencyCode: 'EUR', cents: -100 },
    ]);
  });
});
