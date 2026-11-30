import { beforeEach, describe, expect, it, vi } from 'vitest';

const finance = vi.hoisted(() => ({ getMonthlyStatsByContract: vi.fn() }));

vi.mock('@hominem/finance-services', () => finance);
vi.mock('@hominem/db/core', () => ({ db: {}, sql: vi.fn() }));

import { getMonthlyStatsReport } from './finance.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function monthly(currencyCode: string | null, amount: number | null) {
  return {
    month: '2026-11',
    income: amount,
    expenses: amount,
    net: amount,
    transactionCount: 1,
    averageTransaction: amount,
    topTag: 'Uncategorized',
    topMerchant: 'Unknown',
    tagSpending: [],
    currencyBreakdown: [],
    currencyCode,
    warnings: [],
  };
}

describe('monthly stats formatting', () => {
  beforeEach(() => finance.getMonthlyStatsByContract.mockReset());

  it('formats amounts in the month currency', async () => {
    finance.getMonthlyStatsByContract.mockResolvedValue(monthly('GBP', 1234.5));

    await expect(getMonthlyStatsReport(USER_ID, '2026-11')).resolves.toMatchObject({
      formattedIncome: '£1,234.50',
      formattedAverage: '£1,234.50',
    });
  });

  it('formats nothing when there is no single currency', async () => {
    finance.getMonthlyStatsByContract.mockResolvedValue(monthly(null, 0));

    await expect(getMonthlyStatsReport(USER_ID, '2026-11')).resolves.toMatchObject({
      formattedIncome: null,
      formattedNet: null,
    });
  });
});
