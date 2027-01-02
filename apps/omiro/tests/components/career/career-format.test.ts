import { describe, expect, it } from 'vitest';

import {
  experienceLabel,
  formatPay,
  formatPeriod,
  initialsOf,
  inputToCents,
  parseTechnologies,
  skillLevel,
  SOCIAL_LINKS,
  splitName,
  toSlug,
  toSocialValue,
  toWebAddress,
} from '~/components/career/career-format';

const today = new Date(2026, 0, 15);
const role = (startDate: string | null, endDate: string | null, isCurrent = false) => ({
  endDate,
  isCurrent,
  startDate,
});

describe('periods', () => {
  it('reads days without moving them across a month', () => {
    expect(formatPeriod(role('2024-03-01', null, true))).toBe('Mar 2024 – Present');
    expect(formatPeriod(role('2022-01-01', '2023-12-01'))).toBe('Jan 2022 – Dec 2023');
    expect(formatPeriod(role('2022-01-01', null))).toBe('Jan 2022');
    expect(formatPeriod(role(null, null))).toBe('');
  });

  it('counts months held by two roles once', () => {
    expect(
      experienceLabel([role('2024-01-01', '2024-12-31'), role('2024-06-01', '2025-12-01')], today),
    ).toBe('2 years');
    expect(experienceLabel([role('2025-12-01', null, true)], today)).toBe('2 months');
    expect(experienceLabel([role('2025-02-01', null, true)], today)).toBe('1 year');
  });

  it('says nothing when no role has dates it can count', () => {
    expect(experienceLabel([role(null, null, true), role('2020-01-01', null)], today)).toBeNull();
  });
});

describe('pay', () => {
  it('shows cents as whole money', () => {
    const pay = { currency: 'GBP', salaryHigh: 15_000_000, salaryLow: 12_000_000 };
    expect(formatPay(pay)).toBe('£120,000 – £150,000');
    expect(formatPay({ ...pay, salaryHigh: null })).toBe('From £120,000');
    expect(formatPay({ ...pay, salaryLow: null })).toBe('Up to £150,000');
    expect(formatPay({ ...pay, salaryHigh: null, salaryLow: null })).toBeNull();
  });

  it('survives a currency that is not a code', () => {
    expect(formatPay({ currency: 'pounds', salaryHigh: null, salaryLow: 100_000 })).toBe(
      'From 1,000 pounds',
    );
  });

  it('reads typed amounts', () => {
    expect(inputToCents('£120,000.50')).toBe(12_000_050);
    expect(inputToCents('')).toBeNull();
    expect(inputToCents('1.2.3')).toBeNull();
  });
});

describe('names and links', () => {
  it('splits and abbreviates a name', () => {
    expect(splitName(' Ada  King Lovelace ')).toEqual({
      firstName: 'Ada',
      lastName: 'King Lovelace',
    });
    expect(splitName('Ada')).toEqual({ firstName: 'Ada', lastName: null });
    expect(initialsOf('Ada King Lovelace')).toBe('AL');
    expect(initialsOf('')).toBe('');
  });

  it('makes a link people can type loosely', () => {
    expect(toSlug('Ada Lovelace!')).toBe('ada-lovelace');
    expect(toSlug('ab')).toBeNull();
    expect(toSlug('a'.repeat(51))).toBeNull();
  });

  it('adds a missing scheme and nothing else', () => {
    expect(toWebAddress('engines.test')).toBe('https://engines.test');
    expect(toWebAddress('http://engines.test')).toBe('http://engines.test');
    expect(toWebAddress('  ')).toBeNull();
  });

  it.each([
    ['github', 'https://github.com/ada?tab=repositories', 'ada'],
    ['github', 'not a name', null],
    ['linkedin', 'https://www.linkedin.com/in/ada-lovelace/', 'ada-lovelace'],
    ['twitter', '@ada', 'ada'],
    ['website', 'ada.test', 'https://ada.test'],
    ['website', 'ada', null],
  ])('reads a %s link from %s', (key, typed, expected) => {
    const link = SOCIAL_LINKS.find((candidate) => candidate.key === key);
    expect(link && toSocialValue(link, typed)).toBe(expected);
  });
});

it('splits tools on commas and drops repeats', () => {
  expect(parseTechnologies('Swift, React,, Swift ')).toEqual(['Swift', 'React']);
});

it('puts a level in its band', () => {
  expect([1, 39, 40, 79, 100].map((level) => skillLevel(level)?.label)).toEqual([
    'Familiar',
    'Familiar',
    'Able',
    'Strong',
    'Expert',
  ]);
  expect(skillLevel(null)).toBeUndefined();
});
