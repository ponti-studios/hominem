import { describe, expect, it } from 'vitest';

import { formatDue, formatLength, formatSchedule, isOverdue } from './task-when';

const now = new Date(2026, 11, 5, 12, 0);
const at = (day: number, hour = 0, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString();

describe('task dates', () => {
  it('names nearby days and drops the time on a date-only due date', () => {
    expect(formatDue(at(5), now)).toBe('Today');
    expect(formatDue(at(6, 17), now)).toBe('Tomorrow, 5:00 PM');
    expect(formatDue(at(8), now)).toBe('Tue, Dec 8');
  });

  it('writes a same-day slot once', () => {
    expect(formatSchedule(at(6, 14), at(6, 15), now)).toBe('Tomorrow, 2:00 PM – 3:00 PM');
  });

  it('keeps a date-only due date open until its day is over', () => {
    expect(isOverdue(at(5), now)).toBe(false);
    expect(isOverdue(at(4), now)).toBe(true);
    expect(isOverdue(at(5, 11), now)).toBe(true);
  });

  it('reads lengths in hours and minutes', () => {
    expect([formatLength(45), formatLength(60), formatLength(90)]).toEqual([
      '45 min',
      '1 h',
      '1 h 30 min',
    ]);
  });
});
