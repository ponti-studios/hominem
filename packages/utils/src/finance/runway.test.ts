import { describe, expect, it } from 'vitest';

import {
  lostMonthsLabel,
  monthlyBurn,
  monthsAfterSpending,
  monthsLabel,
  runOutLabel,
  runwayMonths,
  runwayTone,
} from './runway';

describe('runway math', () => {
  it('turns weekly burn into monthly', () => {
    expect(Math.round(monthlyBurn(418))).toBe(1818);
  });

  it('divides cash by burn, and says nothing drains when there is no burn', () => {
    expect(runwayMonths(18000, 1500)).toBe(12);
    expect(runwayMonths(18000, 0)).toBeNull();
    expect(runwayMonths(-50, 1500)).toBe(0);
    expect(runwayMonths(0, 0)).toBe(0);
  });

  it('shortens the answer by what you spend, and ignores junk amounts', () => {
    expect(monthsAfterSpending(18000, 1500, 3000)).toBe(10);
    expect(monthsAfterSpending(18000, 1500, 99999)).toBe(0);
    expect(monthsAfterSpending(18000, 0, 99999)).toBe(0);
    expect(monthsAfterSpending(18000, 0, 100)).toBeNull();
    expect(monthsAfterSpending(18000, 1500, Number.NaN)).toBe(12);
    expect(monthsAfterSpending(18000, 1500, -5)).toBe(12);
  });

  it('colors by how long is left', () => {
    expect(runwayTone(null)).toBe('ok');
    expect(runwayTone(3)).toBe('danger');
    expect(runwayTone(8)).toBe('warning');
    expect(runwayTone(14)).toBe('ok');
  });

  it('labels the big number', () => {
    expect(monthsLabel(14.07)).toBe('14');
    expect(monthsLabel(0.4)).toBe('<1');
    expect(monthsLabel(0)).toBe('0');
    expect(monthsLabel(250)).toBe('99+');
    expect(monthsLabel(null)).toBe('∞');
  });

  it('names the month the cash runs out', () => {
    expect(runOutLabel('2026-12-09', 14)).toBe('Feb 2028');
    expect(runOutLabel('2026-12-09', null)).toBeNull();
    expect(runOutLabel('2026-12-09', 500)).toBeNull();
  });

  it('shows the months a purchase costs', () => {
    expect(lostMonthsLabel(14, 10)).toBe('−4');
    expect(lostMonthsLabel(14, 13.6)).toBe('−0.4');
    expect(lostMonthsLabel(14, 14)).toBeNull();
    expect(lostMonthsLabel(null, 10)).toBeNull();
  });
});
