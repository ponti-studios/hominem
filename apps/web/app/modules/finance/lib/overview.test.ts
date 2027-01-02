import { describe, expect, it } from 'vitest';

import { formatDayHeading, groupByDay } from './overview';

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
