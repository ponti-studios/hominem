import { describe, expect, it } from 'vitest';

import { buildSpendingPace } from './pace';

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
