import { describe, expect, it } from 'vitest';

import {
  addDays,
  dayIndex,
  occurrenceDays,
  planVerdict,
  projectCash,
  type PlanItem,
  type PlanRepeat,
} from './plan';

const from = '2026-12-09';
const item = (date: string, amount: number, repeat: PlanRepeat = 'once'): PlanItem => ({
  id: `${date}-${repeat}`,
  name: 'Planned',
  amount,
  date,
  repeat,
});

describe('days', () => {
  it('counts whole days across months and years', () => {
    expect(dayIndex(from, '2026-12-09')).toBe(0);
    expect(dayIndex(from, '2027-01-15')).toBe(37);
    expect(dayIndex(from, '2026-12-01')).toBe(-8);
    expect(addDays(from, 37)).toBe('2027-01-15');
  });
});

describe('occurrenceDays', () => {
  it('lands a one-off once, and not at all once it has passed', () => {
    expect(occurrenceDays(item('2026-12-19', -1), from, 30)).toEqual([10]);
    expect(occurrenceDays(item('2026-12-01', -1), from, 30)).toEqual([]);
    expect(occurrenceDays(item('2027-03-01', -1), from, 30)).toEqual([]);
  });

  it('repeats weekly and every two weeks', () => {
    expect(occurrenceDays(item('2026-12-11', -1, 'weekly'), from, 22)).toEqual([2, 9, 16]);
    expect(occurrenceDays(item('2026-12-11', -1, 'biweekly'), from, 30)).toEqual([2, 16, 30]);
  });

  it('repeats monthly on the same day, clamped to short months', () => {
    expect(occurrenceDays(item('2026-12-15', -1, 'monthly'), from, 90)).toEqual([6, 37, 68]);
    // Jan 31 -> Feb 28 -> Mar 31
    const days = occurrenceDays(item('2027-01-31', -1, 'monthly'), '2027-01-01', 90);
    expect(days).toEqual([30, 58, 89]);
  });
});

describe('projectCash', () => {
  it('steps by each item on the days it lands', () => {
    const points = projectCash({
      cash: 1000,
      items: [item('2026-12-19', -400), item('2026-12-11', 100, 'weekly')],
      from,
      days: 20,
    });
    expect(points[0]).toBe(1000);
    expect(points[2]).toBe(1100);
    expect(points[9]).toBe(1200);
    expect(points[10]).toBe(1200 - 400);
    expect(points[20]).toBe(1200 - 400 + 100);
  });

  it('is flat when nothing is planned', () => {
    const points = projectCash({ cash: 500, items: [], from, days: 5 });
    expect(points.every((point) => point === 500)).toBe(true);
  });

  it('ignores one-offs dated before today', () => {
    const points = projectCash({ cash: 500, items: [item('2026-12-01', -400)], from, days: 5 });
    expect(points.every((point) => point === 500)).toBe(true);
  });
});

describe('planVerdict', () => {
  it('is clear while cash stays above the reserve', () => {
    expect(planVerdict([900, 950, 1000], 800, from)).toEqual({ kind: 'clear' });
  });

  it('names the first day cash slips under the reserve', () => {
    expect(planVerdict([900, 700, 600], 800, from)).toEqual({ kind: 'dip', date: '2026-12-10' });
  });

  it('prefers running out over the reserve dip', () => {
    expect(planVerdict([900, 700, -5], 800, from)).toEqual({ kind: 'out', date: '2026-12-11' });
  });

  it('has no dip when there is no reserve', () => {
    expect(planVerdict([100, 50], 0, from)).toEqual({ kind: 'clear' });
  });
});
