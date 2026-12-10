import { describe, expect, it } from 'vitest';

import { shortDate } from './transfers';

describe('shortDate', () => {
  it('writes a short calendar date', () => {
    expect(shortDate('2026-12-03')).toBe('Dec 3');
    expect(shortDate('nonsense')).toBe('nonsense');
  });
});
