import { describe, expect, it } from 'vitest';

import { formatCurrency } from './numbers';

describe('formatCurrency', () => {
  it('uses the currency default precision instead of forcing whole units', () => {
    expect(formatCurrency(1234.5, 'GBP', 'en-GB')).toBe('£1,234.50');
  });

  it('supports currencies with no minor units', () => {
    expect(formatCurrency(1234, 'JPY', 'ja-JP')).toBe('￥1,234');
  });

  it('supports currencies with three minor units', () => {
    expect(formatCurrency(12.345, 'KWD', 'en-KW')).toBe('KWD 12.345');
  });
});
