import { describe, expect, it } from 'vitest';

import { factsLabel, groupDigits, savedLabel } from '~/services/memory/memory-format';

describe('factsLabel', () => {
  it('formats counts with thousands separators', () => {
    expect(groupDigits(1284)).toBe('1,284');
  });

  it('says one fact and many facts', () => {
    expect(factsLabel(0)).toBe('0 facts');
    expect(factsLabel(1)).toBe('1 fact');
    expect(factsLabel(4)).toBe('4 facts');
    expect(factsLabel(999)).toBe('999 facts');
    expect(factsLabel(1284)).toBe('1,284 facts');
    expect(factsLabel(5000)).toBe('5,000 facts');
  });
});

describe('savedLabel', () => {
  const now = new Date(2026, 9, 8, 15, 0, 0); // Thursday 8 October 2026

  it('names today and yesterday', () => {
    expect(savedLabel(new Date(2026, 9, 8, 1, 0, 0).toISOString(), now)).toBe('Saved today');
    expect(savedLabel(new Date(2026, 9, 7, 23, 0, 0).toISOString(), now)).toBe('Saved yesterday');
  });

  it('names the weekday within the last week', () => {
    expect(savedLabel(new Date(2026, 9, 5, 9, 0, 0).toISOString(), now)).toBe('Saved Mon');
  });

  it('gives the date after that', () => {
    expect(savedLabel(new Date(2026, 8, 12, 9, 0, 0).toISOString(), now)).toBe('Saved 12 Sep');
  });

  it('says nothing for a date it cannot read', () => {
    expect(savedLabel('', now)).toBe('');
  });
});
