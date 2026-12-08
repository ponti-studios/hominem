import { describe, expect, it } from 'vitest';

import { normalizeRulingMerchant } from './rulings';

describe('normalizeRulingMerchant', () => {
  it('normalizes processor prefixes while keeping distinct merchant text', () => {
    expect(normalizeRulingMerchant(' SQ *Climpson & Son ')).toBe('climpson son');
    expect(normalizeRulingMerchant('TST*The Cock Taver')).toBe('the cock taver');
    expect(normalizeRulingMerchant('The Cock Tavern London')).toBe('the cock tavern london');
  });
});
