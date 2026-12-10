import { describe, expect, it } from 'vitest';

import {
  balanceAsBankShows,
  gapToBank,
  isDebtAccount,
  labelCardCredit,
  targetBalance,
} from './match';

describe('fixing a balance against the bank', () => {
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

describe('labelCardCredit', () => {
  it('says "credit" only when a card owes you', () => {
    expect(labelCardCredit('$292', 292, 'credit_card')).toBe('$292 credit');
    expect(labelCardCredit('-$642', -642, 'credit_card')).toBe('-$642');
    expect(labelCardCredit('$0', 0, 'credit')).toBe('$0');
    expect(labelCardCredit('$292', 292, 'checking')).toBe('$292');
  });
});
