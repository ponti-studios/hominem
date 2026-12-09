import { describe, expect, it } from 'vitest';

import { balanceAsBankShows, gapToBank, isDebtAccount, matchStatus, targetBalance } from './match';

const today = new Date('2026-12-09T12:00:00Z');

describe('matchStatus', () => {
  it('worries about accounts never matched', () => {
    expect(matchStatus(null, today)).toEqual({ tone: 'warning', label: 'Never matched' });
  });

  it('is calm for a recent match and louder as it ages', () => {
    expect(matchStatus('2026-12-09', today)).toEqual({ tone: 'ok', label: 'Matched today' });
    expect(matchStatus('2026-12-08', today).label).toBe('Matched yesterday');
    expect(matchStatus('2026-12-06', today)).toEqual({ tone: 'ok', label: 'Matched 3d ago' });
    expect(matchStatus('2026-11-01', today)).toEqual({ tone: 'warning', label: 'Matched 5w ago' });
    expect(matchStatus('2026-09-09', today)).toEqual({ tone: 'danger', label: 'Matched 3mo ago' });
  });
});

describe('matching against the bank', () => {
  it('flips the sign for cards and loans', () => {
    expect(isDebtAccount('credit')).toBe(true);
    expect(isDebtAccount('credit_card')).toBe(true);
    expect(isDebtAccount('Loan')).toBe(true);
    expect(isDebtAccount('checking')).toBe(false);
    expect(balanceAsBankShows(-642, true)).toBe(642);
    expect(balanceAsBankShows(22061, false)).toBe(22061);
  });

  it('measures the gap in the bank’s terms', () => {
    expect(gapToBank('22019.5', 22061, false)).toBe(-41.5);
    expect(gapToBank('22061', 22061, false)).toBe(0);
    expect(gapToBank('600', -642, true)).toBe(-42);
    expect(gapToBank('', 22061, false)).toBeNull();
    expect(gapToBank('-', 22061, false)).toBeNull();
  });

  it('posts what the ledger stores', () => {
    expect(targetBalance('22019.5', false)).toBe(22019.5);
    expect(targetBalance('-120', false)).toBe(-120);
    expect(targetBalance('642', true)).toBe(-642);
    expect(targetBalance('', false)).toBeNull();
  });
});
