import { describe, expect, it } from 'vitest';

import {
  HEAD_H,
  ROW_H,
  buildRiver,
  buildSearch,
  highlight,
  itemAtOffset,
  monthOfItem,
  needsRail,
  railItem,
  railPosition,
} from '~/services/memory/memory-river';

const months = [
  { key: '2026-10', title: 'October', start: 0, count: 3 },
  { key: '2026-09', title: 'September', start: 3, count: 1 },
  { key: '2025-03', title: 'March 2025', start: 4, count: 6 },
];

describe('buildRiver', () => {
  const river = buildRiver(months);

  it('puts a header before each month and marks the first and last row of it', () => {
    expect(river.items).toHaveLength(3 + 10);
    expect(river.heads).toEqual([0, 4, 6]);
    expect(river.items[0]).toEqual({ kind: 'head', key: '2026-10', title: 'October' });
    expect(river.items[1]).toEqual({ kind: 'row', index: 0, first: true, last: false });
    expect(river.items[3]).toEqual({ kind: 'row', index: 2, first: false, last: true });
    expect(river.items[5]).toEqual({ kind: 'row', index: 3, first: true, last: true });
  });

  it('measures every item, so any place can be jumped to exactly', () => {
    expect(river.offsets[0]).toBe(0);
    expect(river.offsets[1]).toBe(HEAD_H);
    expect(river.offsets[4]).toBe(HEAD_H + 3 * ROW_H);
    expect(river.offsets[river.items.length]).toBe(3 * HEAD_H + 10 * ROW_H);
  });
});

describe('buildSearch', () => {
  it('has one header and the matches', () => {
    const found = buildSearch(2);
    expect(found.items.map((item) => item.kind)).toEqual(['head', 'row', 'row']);
    expect(found.heads).toEqual([0]);
    expect(buildSearch(0).items).toHaveLength(0);
    expect(buildSearch(0).heads).toEqual([]);
  });
});

describe('finding a place', () => {
  const river = buildRiver(months);

  it('finds the item at a scroll offset', () => {
    expect(itemAtOffset(river.offsets, 0)).toBe(0);
    expect(itemAtOffset(river.offsets, HEAD_H - 1)).toBe(0);
    expect(itemAtOffset(river.offsets, HEAD_H)).toBe(1);
    expect(itemAtOffset(river.offsets, 99999)).toBe(river.items.length - 1);
  });

  it('finds the month an item belongs to', () => {
    expect(monthOfItem(river.heads, 0)).toBe(0);
    expect(monthOfItem(river.heads, 3)).toBe(0);
    expect(monthOfItem(river.heads, 4)).toBe(1);
    expect(monthOfItem(river.heads, 12)).toBe(2);
  });
});

describe('the rail', () => {
  const river = buildRiver(months);

  it('gives every month equal room, however many facts it holds', () => {
    expect(railItem(river, 0)).toBe(0);
    expect(railItem(river, 1 / 3)).toBe(4);
    expect(railItem(river, 2 / 3)).toBe(6);
    expect(railItem(river, 1)).toBe(river.items.length - 1);
  });

  it('clamps a touch outside the rail', () => {
    expect(railItem(river, -0.5)).toBe(0);
    expect(railItem(river, 2)).toBe(river.items.length - 1);
  });

  it('puts the thumb back where a place came from', () => {
    const big = buildRiver(
      [0, 1, 2, 3, 4].map((n) => ({ key: `m${n}`, title: `M${n}`, start: n * 40, count: 40 })),
    );
    for (const position of [0, 0.2, 0.5, 0.8]) {
      const item = railItem(big, position);
      expect(Math.abs(railPosition(big, item) - position)).toBeLessThan(0.03);
    }
    expect(railPosition(river, 0)).toBe(0);
    expect(railPosition(river, river.items.length - 1)).toBe(1);
  });

  it('copes with an empty list', () => {
    const empty = buildRiver([]);
    expect(railItem(empty, 0.5)).toBe(0);
    expect(railPosition(empty, 0)).toBe(0);
  });
});

describe('needsRail', () => {
  it('shows only when the list is longer than two screens', () => {
    expect(needsRail(10, 700)).toBe(false);
    expect(needsRail(20, 700)).toBe(true);
  });
});

describe('highlight', () => {
  it('marks every place the query appears, ignoring case', () => {
    expect(highlight('Sleeps badly; sleep well', 'SLEEP')).toEqual([
      { text: 'Sleep', hit: true },
      { text: 's badly; ', hit: false },
      { text: 'sleep', hit: true },
      { text: ' well', hit: false },
    ]);
  });

  it('leaves the text whole when nothing is typed or nothing matches', () => {
    expect(highlight('Rows on Sundays', '')).toEqual([{ text: 'Rows on Sundays', hit: false }]);
    expect(highlight('Rows on Sundays', 'zebra')).toEqual([
      { text: 'Rows on Sundays', hit: false },
    ]);
  });
});
