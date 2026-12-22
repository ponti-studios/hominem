import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';

import { bucketLabel, defaultGroupBy, presetRange, timesLabel } from './ranges';

describe('presetRange', () => {
  const today = new Date(2026, 11, 5);
  const start = (preset: Parameters<typeof presetRange>[0]) =>
    format(presetRange(preset, today).from, 'yyyy-MM-dd');

  it('counts the current month and starts on a first', () => {
    expect(start('1m')).toBe('2026-12-01');
    expect(start('3m')).toBe('2026-10-01');
    expect(start('6m')).toBe('2026-07-01');
    expect(start('12m')).toBe('2026-01-01');
    expect(start('ytd')).toBe('2026-01-01');
  });

  it('groups one month by day and longer ranges by month', () => {
    expect(defaultGroupBy('1m')).toBe('day');
    expect(defaultGroupBy('3m')).toBe('month');
    expect(defaultGroupBy('ytd')).toBe('month');
  });

  it('words one transaction properly', () => {
    expect(timesLabel(1)).toBe('1 transaction');
    expect(timesLabel(2)).toBe('2 transactions');
  });
});

describe('bucketLabel', () => {
  it('names months, weeks and days', () => {
    expect(bucketLabel('2026-12', 'month')).toBe('Dec 2026');
    expect(bucketLabel('2026-11-30', 'week')).toBe('Week of Nov 30');
    expect(bucketLabel('2026-12-05', 'day')).toBe('Dec 5');
  });
});
