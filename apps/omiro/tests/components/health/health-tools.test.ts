import { describe, expect, it } from 'vitest';

import {
  defaultVisitTime,
  formatVisitDate,
  isLegacyVisit,
  isUpcomingVisit,
  medicationSupply,
  parseKitchenAmount,
  parsePainLevel,
  slugify,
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

describe('parsePainLevel', () => {
  it('parses whole numbers from 1 to 10 and clears on blank', () => {
    expect(parsePainLevel('5')).toBe(5);
    expect(parsePainLevel(' 10 ')).toBe(10);
    expect(parsePainLevel('')).toBeNull();
  });

  it('rejects decimals, out-of-range, and non-numeric input', () => {
    for (const input of ['0', '11', '5.5', '-2', 'abc']) {
      expect(() => parsePainLevel(input), input).toThrow('Enter a whole number from 1 to 10.');
    }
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
