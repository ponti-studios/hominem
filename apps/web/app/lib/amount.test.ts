import { describe, expect, it } from 'vitest';

import { cleanAmount, groupAmount } from './amount';

describe('cleanAmount', () => {
  it('keeps digits only by default', () => {
    expect(cleanAmount('$22,019.50')).toBe('22019');
    expect(cleanAmount('abc')).toBe('');
    expect(cleanAmount('007')).toBe('7');
  });

  it('allows a point and limits the places after it', () => {
    expect(cleanAmount('22019.567', { decimals: 2 })).toBe('22019.56');
    expect(cleanAmount('12.', { decimals: 2 })).toBe('12.');
    expect(cleanAmount('1.2.3', { decimals: 2 })).toBe('1.23');
    expect(cleanAmount('0.5', { decimals: 2 })).toBe('0.5');
  });

  it('allows a leading minus only when asked', () => {
    expect(cleanAmount('-50', { allowNegative: true })).toBe('-50');
    expect(cleanAmount('-', { allowNegative: true })).toBe('-');
    expect(cleanAmount('5-0', { allowNegative: true })).toBe('50');
    expect(cleanAmount('-50')).toBe('50');
  });
});

describe('groupAmount', () => {
  it('adds thousands separators and keeps what was typed', () => {
    expect(groupAmount('22019.5')).toBe('22,019.5');
    expect(groupAmount('-1234567')).toBe('-1,234,567');
    expect(groupAmount('12.')).toBe('12.');
    expect(groupAmount('')).toBe('');
    expect(groupAmount('-')).toBe('-');
  });
});
