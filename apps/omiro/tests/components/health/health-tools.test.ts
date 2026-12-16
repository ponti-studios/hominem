import { describe, expect, it } from 'vitest';

import {
  defaultVisitTime,
  formatDelta,
  formatDistance,
  formatDuration,
  formatKg,
  formatVisitDate,
  isLegacyVisit,
  isUpcomingVisit,
  medicationSupply,
  parseKitchenAmount,
  painTone,
  sinceLabel,
  visitDateBlock,
  visitHeadline,
  visitQuickTimes,
  weightSummary,
  workoutTitle,
  slugify,
  sparklinePoints,
  toVisitDateTime,
} from '~/components/health/health-tools';

describe('medicationSupply', () => {
  it('counts full doses and the remainder', () => {
    expect(medicationSupply('100', '25')).toEqual({ valid: true, fullDoses: 4, remaining: 0 });
    expect(medicationSupply('100', '30')).toEqual({ valid: true, fullDoses: 3, remaining: 10 });
  });

  it('handles fractional doses without floating-point leakage', () => {
    const result = medicationSupply('0.3', '0.1');
    expect(result.valid).toBe(true);
    if (!result.valid) {
      return;
    }
    expect(result.fullDoses).toBe(3);
    expect(Math.abs(result.remaining)).toBeLessThan(1e-9);
  });

  it('rejects empty, zero, negative, and non-numeric input', () => {
    const cases: [string, string][] = [
      ['', '25'],
      ['100', ''],
      ['0', '25'],
      ['100', '0'],
      ['-5', '25'],
      ['100', '-1'],
      ['abc', '25'],
      ['100', 'xyz'],
    ];
    for (const [supply, dose] of cases) {
      expect(medicationSupply(supply, dose), `${supply}/${dose}`).toEqual({
        valid: false,
        fullDoses: 0,
        remaining: 0,
      });
    }
  });

  it('caps the supported dose count at one million', () => {
    expect(medicationSupply('1000000', '1').valid).toBe(true);
    expect(medicationSupply('1000001', '1').valid).toBe(false);
    expect(medicationSupply('2000000', '1').valid).toBe(false);
  });

  it('a dose larger than the supply leaves everything remaining', () => {
    expect(medicationSupply('10', '25')).toEqual({ valid: true, fullDoses: 0, remaining: 10 });
  });
});

describe('visit helpers', () => {
  it('legacy free-form dates are flagged, ISO dates are not', () => {
    expect(isLegacyVisit('next Tuesday')).toBe(true);
    expect(isLegacyVisit('2026-12-11')).toBe(false);
  });

  it('formatVisitDate falls back to the raw string for unparseable input', () => {
    expect(formatVisitDate('next Tuesday', '10:00')).toBe('next Tuesday at 10:00');
    expect(formatVisitDate('2026-12-11', 'noon')).toBe('2026-12-11 at noon');
  });

  it('isUpcomingVisit respects status, legacy dates, and the clock', () => {
    const now = new Date('2026-12-11T12:00:00').getTime();
    expect(isUpcomingVisit({ status: 'upcoming', date: '2026-12-12', time: '09:00' }, now)).toBe(
      true,
    );
    expect(isUpcomingVisit({ status: 'upcoming', date: '2026-12-11', time: '09:00' }, now)).toBe(
      false,
    );
    expect(isUpcomingVisit({ status: 'cancelled', date: '2026-12-12', time: '09:00' }, now)).toBe(
      false,
    );
    expect(isUpcomingVisit({ status: 'completed', date: '2026-12-12', time: '09:00' }, now)).toBe(
      false,
    );
    expect(isUpcomingVisit({ status: 'upcoming', date: 'sometime soon', time: '09:00' }, now)).toBe(
      true,
    );
  });

  it('toVisitDateTime formats local wall-clock parts', () => {
    expect(toVisitDateTime(new Date(2026, 11, 20, 9, 5))).toEqual({
      date: '2026-12-20',
      time: '09:05',
    });
  });

  it('defaultVisitTime rounds up to the next whole hour', () => {
    const next = defaultVisitTime(new Date(2026, 11, 20, 9, 5, 42));
    expect(toVisitDateTime(next)).toEqual({ date: '2026-12-20', time: '10:00' });
    const midnight = defaultVisitTime(new Date(2026, 11, 20, 23, 30));
    expect(toVisitDateTime(midnight)).toEqual({ date: '2026-12-21', time: '00:00' });
  });
});

describe('parseKitchenAmount', () => {
  it('parses whole and decimal quantities, accepting a comma', () => {
    expect(parseKitchenAmount('2')).toBe(2);
    expect(parseKitchenAmount(' 2,5 ')).toBe(2.5);
    expect(parseKitchenAmount('0')).toBe(0);
  });

  it('rejects empty, negative, and non-numeric input', () => {
    for (const input of ['', '-1', 'abc', '1.2.3', '1e3']) {
      expect(() => parseKitchenAmount(input), input).toThrow('Enter a quantity');
    }
  });
});

describe('slugify', () => {
  it('lowercases and joins words with hyphens', () => {
    expect(slugify('Oat Milk')).toBe('oat-milk');
    expect(slugify('  Olive Oil (extra virgin) ')).toBe('olive-oil-extra-virgin');
  });
});

describe('painTone', () => {
  it('maps 1-3 to good, 4-6 to warn, 7-10 to bad', () => {
    expect([1, 3].map(painTone)).toEqual(['good', 'good']);
    expect([4, 6].map(painTone)).toEqual(['warn', 'warn']);
    expect([7, 10].map(painTone)).toEqual(['bad', 'bad']);
  });

  it('has no tone before a level is set', () => {
    expect(painTone(null)).toBeNull();
    expect(painTone(0)).toBeNull();
  });
});

describe('sinceLabel', () => {
  const now = new Date('2026-12-15T12:00:00Z').getTime();
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();

  it('uses the fewest words', () => {
    expect(sinceLabel(ago(0), now)).toBe('Today');
    expect(sinceLabel(ago(1), now)).toBe('1 day');
    expect(sinceLabel(ago(3), now)).toBe('3 days');
    expect(sinceLabel(ago(21), now)).toBe('3 weeks');
    expect(sinceLabel(ago(120), now)).toBe('4 months');
  });

  it('is blank for an unparseable date and never negative', () => {
    expect(sinceLabel('nope', now)).toBe('');
    expect(sinceLabel(ago(-2), now)).toBe('Today');
  });
});

describe('visit display helpers', () => {
  it('visitHeadline joins day and time, and passes legacy dates through', () => {
    expect(visitHeadline('2026-12-17', '09:30')).toMatch(/17/);
    expect(visitHeadline('2026-12-17', '09:30')).toMatch(/,/);
    expect(visitHeadline('sometime in spring', '')).toBe('sometime in spring');
  });

  it('visitDateBlock splits weekday and day number, and skips legacy dates', () => {
    expect(visitDateBlock('2026-12-17')?.day).toBe('17');
    expect(visitDateBlock('2026-12-17')?.weekday).toBeTruthy();
    expect(visitDateBlock('sometime in spring')).toBeNull();
  });

  it('visitQuickTimes are in the future at 9:00', () => {
    const now = new Date(2026, 11, 15, 22, 30);
    const times = visitQuickTimes(now);
    expect(times.map((time) => time.key)).toEqual(['tomorrow', 'week', 'fortnight']);
    for (const time of times) {
      expect(time.value.getTime()).toBeGreaterThan(now.getTime());
      expect(time.value.getHours()).toBe(9);
    }
    expect(times[0]?.value.getDate()).toBe(16);
  });
});

describe('weightSummary', () => {
  const sample = (kg: number, day: number) => ({
    kg,
    measuredAt: new Date(Date.UTC(2026, 11, day, 7)).toISOString(),
  });

  it('is null without readings', () => {
    expect(weightSummary([])).toBeNull();
  });

  it('compares with the newest reading at least a week older', () => {
    const summary = weightSummary([sample(80, 15), sample(80.4, 12), sample(81, 8), sample(82, 1)]);
    expect(summary).toEqual({ kg: 80, deltaKg: -1 });
  });

  it('has no delta until a week of history exists', () => {
    expect(weightSummary([sample(80, 15), sample(80.4, 14)])).toEqual({ kg: 80, deltaKg: null });
  });
});

describe('weight and workout formatting', () => {
  it('formats kg and deltas with one decimal and a real minus', () => {
    expect(formatKg(80.14)).toBe('80.1 kg');
    expect(formatKg(80)).toBe('80.0 kg');
    expect(formatDelta(-0.4)).toBe('−0.4 kg');
    expect(formatDelta(1.2)).toBe('+1.2 kg');
    expect(formatDelta(0)).toBe('No change');
  });

  it('formats durations compactly', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(1920)).toBe('32 min');
    expect(formatDuration(3900)).toBe('1 h 05 min');
  });

  it('formats distance in km above a kilometre', () => {
    expect(formatDistance(5234)).toBe('5.2 km');
    expect(formatDistance(800)).toBe('800 m');
  });

  it('titles workouts', () => {
    expect(workoutTitle('running')).toBe('Running');
    expect(workoutTitle('hiit')).toBe('HIIT');
  });
});

describe('sparklinePoints', () => {
  it('needs two points', () => {
    expect(sparklinePoints([80], 100, 20)).toBe('');
  });

  it('maps the lowest value to the bottom and the highest to the top', () => {
    expect(sparklinePoints([1, 2, 3], 100, 20, 0)).toBe('0,20 50,10 100,0');
  });

  it('draws flat data through the middle', () => {
    expect(sparklinePoints([5, 5], 10, 20)).toBe('0,10 10,10');
  });
});
