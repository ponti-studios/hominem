import { describe, expect, it } from 'vitest';

import {
  amountScale,
  columnAt,
  columnCentre,
  linePath,
} from '~/components/finance/insights/chart-geometry';
import {
  budgetMeters,
  currencySymbol,
  localDay,
  parseAmount,
  remainingLabel,
  shortDay,
  usedFraction,
} from '~/components/finance/insights/insights-format';
import { fillBuckets, totals } from '~/components/finance/insights/series';
import { budgetListSchema } from '~/services/finance/insights-schema';

import { budgetList, seriesPoint } from '../../fixtures/finance';

describe('parseAmount', () => {
  it.each([
    ['1234.56', 1234.56],
    ['1,234.56', 1234.56],
    ['1234,56', 1234.56],
    ['1,234', 1234],
    ['1 234,5', 1234.5],
    ['12.', 12],
    ['.5', 0.5],
    ['-50', -50],
    ['0', 0],
    ['10.999', 11],
  ])('reads %s', (text, amount) => expect(parseAmount(text)).toBe(amount));

  it.each(['', '.', '-', 'abc', '1.2.3', '12abc'])('refuses %j', (text) =>
    expect(parseAmount(text)).toBeNull(),
  );
});

describe('labels', () => {
  it('reads the symbol off any currency', () => {
    expect(['USD', 'GBP', 'EUR', 'JPY'].map(currencySymbol)).toEqual(['$', '£', '€', '¥']);
  });

  it('keeps a day the same day everywhere', () => {
    expect(shortDay('2026-12-30')).toBe('Dec 30');
    expect(shortDay('soon')).toBe('soon');
    expect(localDay('2026-12-30').getDate()).toBe(30);
  });

  it('says how much is left, or over', () => {
    expect(remainingLabel(150, 'USD')).toBe('$150.00 left');
    expect(remainingLabel(-25, 'USD')).toBe('$25.00 over');
  });
});

describe('budgetMeters', () => {
  it('puts the fullest first and leaves tag budgets inside their category', () => {
    expect(budgetMeters(budgetListSchema.parse(budgetList))).toMatchObject([
      { cadence: 'week', fraction: 1.1, name: 'Dining out', remaining: -25, uncounted: 3 },
      { cadence: 'month', fraction: 0.4, name: 'Groceries', remaining: 150 },
    ]);
  });

  it('shows nothing until there is a primary currency to count in', () => {
    const [budget] = budgetList.budgets;
    const list = { ...budgetList, budgets: budget ? [budget] : [], primaryCurrency: null };
    expect(budgetMeters(budgetListSchema.parse(list))).toEqual([]);
  });

  it('treats any spending against nothing as all of it', () => {
    expect(usedFraction(10, 0)).toBe(1);
    expect(usedFraction(0, 0)).toBe(0);
    expect(usedFraction(10, -5)).toBe(1);
  });
});

describe('fillBuckets', () => {
  it('puts quiet days back', () => {
    const points = fillBuckets([seriesPoint('2026-12-02', 50), seriesPoint('2026-12-04', 10, 5)], {
      from: '2026-12-01',
      groupBy: 'day',
      to: '2026-12-04',
    });
    expect(points.map(({ spent }) => spent)).toEqual([0, 50, 0, 10]);
    expect(totals(points)).toEqual({ income: 5, net: -55, spent: 60 });
  });

  it('starts weeks on a Monday and covers part ones', () => {
    const points = fillBuckets([seriesPoint('2026-11-30', 7)], {
      from: '2026-12-02',
      groupBy: 'week',
      to: '2026-12-14',
    });
    expect(points.map(({ date }) => date)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(points[0]?.spent).toBe(7);
  });

  it('counts months across a year end', () => {
    const points = fillBuckets([], { from: '2026-11-15', groupBy: 'month', to: '2027-01-02' });
    expect(points.map(({ date }) => date)).toEqual(['2026-11', '2026-12', '2027-01']);
  });
});

describe('chart geometry', () => {
  it('keeps zero in view on both sides', () => {
    const up = amountScale([100, 50], 116);
    expect(up(0)).toBe(108);
    expect(up(100)).toBe(8);
    const down = amountScale([-100, null, 100], 116);
    expect(down(0)).toBe(58);
  });

  it('survives having nothing to show', () => {
    expect(Number.isFinite(amountScale([], 100)(0))).toBe(true);
    expect(Number.isFinite(amountScale([0, 0], 100)(0))).toBe(true);
    expect(linePath([], 100, (value) => value)).toBe('');
  });

  it('finds the column under a finger, and holds at the edges', () => {
    expect(columnAt(columnCentre(3, 10, 300), 10, 300)).toBe(3);
    expect(columnAt(-20, 10, 300)).toBe(0);
    expect(columnAt(999, 10, 300)).toBe(9);
  });

  it('breaks the line where nothing is known', () => {
    expect(linePath([1, 2, null, 3], 40, (value) => value)).toBe('M5.0 1.0 L15.0 2.0 M35.0 3.0');
  });
});
