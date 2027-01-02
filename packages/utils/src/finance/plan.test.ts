import { describe, expect, it } from 'vitest';

import {
  addDays,
  dayIndex,
  lowestPoint,
  lowTone,
  occurrenceDays,
  projectCash,
  starterPlan,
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

describe('lowestPoint', () => {
  it('finds the lowest day and how low cash gets', () => {
    expect(lowestPoint([900, 700, 600, 800], from)).toEqual({
      amount: 600,
      day: 2,
      date: '2026-12-11',
    });
  });

  it('takes the first day on a tie', () => {
    expect(lowestPoint([500, 400, 400, 900], from).day).toBe(1);
  });

  it('can be today, and can be negative', () => {
    expect(lowestPoint([-50, 20, 100], from)).toEqual({ amount: -50, day: 0, date: from });
  });
});

describe('lowTone', () => {
  const low = (amount: number) => ({ amount, day: 0, date: from });

  it('warns under the reserve and alarms under zero', () => {
    expect(lowTone(low(600), 500)).toBe('ok');
    expect(lowTone(low(400), 500)).toBe('warning');
    expect(lowTone(low(-1), 500)).toBe('danger');
    expect(lowTone(low(0), 0)).toBe('ok');
  });
});

describe('starterPlan', () => {
  it('turns usual income and spending into repeating rows', () => {
    expect(starterPlan(from, 6700, 1000)).toMatchObject([
      { amount: 6700, date: '2027-01-01', repeat: 'monthly' },
      { amount: -230.77, date: from, repeat: 'weekly' },
    ]);
  });

  it('leaves out what the history does not know', () => {
    expect(starterPlan(from, null, 0)).toEqual([]);
    expect(starterPlan('', 6700, 1000)).toEqual([]);
  });
});
