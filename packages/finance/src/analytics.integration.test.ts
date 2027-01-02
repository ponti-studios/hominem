import { randomUUID } from 'node:crypto';

import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import {
  createAccount,
  createTransaction,
  getMonthlyStatsByContract,
  getSpendingTimeSeriesByContract,
  getTagBreakdownByContract,
  getTopMerchantsByContract,
  replaceTransactionTags,
} from './index';
import { seedTag, seedTransactions } from './test/factory';
import { financeIntegrationTest } from './test/fixtures';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

describeIntegration('finance analytics integration', () => {
  let ownerId: string;
  let accountId: string;
  let foodTagId: string;
  let travelTagId: string;

  financeIntegrationTest.beforeEach(async ({ financeFixture }) => {
    ownerId = financeFixture.ownerId;
    accountId = '';
    foodTagId = randomUUID();
    travelTagId = randomUUID();

    await seedTag({ id: foodTagId, ownerUserid: ownerId, name: 'food' });
    await seedTag({ id: travelTagId, ownerUserid: ownerId, name: 'travel' });

    const account = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Analytics Checking',
      accountType: 'depository',
    });
    accountId = account.id;
  });

  financeIntegrationTest('leaves transfers out of spending and income', async () => {
    await seedTransactions(
      ownerId,
      [
        { amount: -45, transactionType: 'debit' as const },
        { amount: 100, transactionType: 'credit' as const },
        { amount: -500, transactionType: 'transfer' as const },
        { amount: 500, transactionType: 'transfer' as const },
      ].map((row) => ({
        ...row,
        accountId,
        currencyCode: 'USD',
        postedOn: '2026-02-10',
        description: 'Row',
      })),
    );

    const stats = await getMonthlyStatsByContract({ userId: ownerId, month: '2026-02' });
    expect(stats).toMatchObject({ expenses: 45, income: 100, transactionCount: 2 });
  });

  financeIntegrationTest(
    'uses tag classification for tag breakdown and merchant aggregates',
    async () => {
      const lunch = await createTransaction({
        currencyCode: 'USD',
        userId: ownerId,
        accountId,
        amount: -45,
        description: 'Lunch',
        postedOn: '2026-02-10',
        merchantName: 'Cafe One',
      });
      const travel = await createTransaction({
        currencyCode: 'USD',
        userId: ownerId,
        accountId,
        amount: -70,
        description: 'Train',
        postedOn: '2026-02-11',
        merchantName: 'Rail Co',
      });

      await replaceTransactionTags(lunch.id, ownerId, [foodTagId]);
      await replaceTransactionTags(travel.id, ownerId, [travelTagId]);

      const breakdown = await getTagBreakdownByContract({
        userId: ownerId,
        dateFrom: '2026-02-01',
        dateTo: '2026-02-28',
        limit: 10,
      });
      expect(breakdown).toEqual([
        { tag: 'travel', amount: 70, transactionCount: 1 },
        { tag: 'food', amount: 45, transactionCount: 1 },
      ]);

      const merchantsResult = await getTopMerchantsByContract({
        userId: ownerId,
        dateFrom: '2026-02-01',
        dateTo: '2026-02-28',
        limit: 2,
      });
      expect(merchantsResult.merchants).toEqual([
        { name: 'Rail Co', totalSpent: 70, transactionCount: 1, currencyCode: 'USD' },
        { name: 'Cafe One', totalSpent: 45, transactionCount: 1, currencyCode: 'USD' },
      ]);
      expect(merchantsResult.currencyCode).toBe('USD');
      expect(merchantsResult.warnings).toEqual([]);
    },
  );

  financeIntegrationTest(
    'keeps merchant totals separate when transactions use different currencies',
    async () => {
      await createTransaction({
        userId: ownerId,
        accountId,
        amount: -140.25,
        description: 'Euro purchase',
        postedOn: '2026-02-12',
        merchantName: 'Cafe One',
        currencyCode: 'EUR',
      });
      await createTransaction({
        currencyCode: 'USD',
        userId: ownerId,
        accountId,
        amount: -40,
        description: 'Dollar purchase',
        postedOn: '2026-02-13',
        merchantName: 'Cafe One',
      });

      const result = await getTopMerchantsByContract({
        userId: ownerId,
        dateFrom: '2026-02-01',
        dateTo: '2026-02-28',
        limit: 5,
      });

      expect(result.merchants).toEqual([
        { name: 'Cafe One', totalSpent: 140.25, transactionCount: 1, currencyCode: 'EUR' },
        { name: 'Cafe One', totalSpent: 40, transactionCount: 1, currencyCode: 'USD' },
      ]);
      expect(result.currencyCode).toBeNull();
    },
  );

  financeIntegrationTest(
    'returns monthly stats and time series from shared analytics dataset',
    async () => {
      await createTransaction({
        currencyCode: 'USD',
        userId: ownerId,
        accountId,
        amount: 3000,
        description: 'Paycheck',
        postedOn: '2026-01-01',
        merchantName: null,
      });
      const groceries = await createTransaction({
        currencyCode: 'USD',
        userId: ownerId,
        accountId,
        amount: -120,
        description: 'Groceries',
        postedOn: '2026-01-05',
        merchantName: 'Store',
      });
      await replaceTransactionTags(groceries.id, ownerId, [foodTagId]);

      const monthly = await getMonthlyStatsByContract({
        userId: ownerId,
        month: '2026-01',
      });
      expect(monthly.income).toBe(3000);
      expect(monthly.expenses).toBe(120);
      expect(monthly.topTag).toBe('food');
      expect(monthly.topMerchant).toBe('Store');
      expect(monthly.tagSpending).toEqual([{ name: 'food', amount: 120, currencyCode: 'USD' }]);

      const series = await getSpendingTimeSeriesByContract({
        userId: ownerId,
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        groupBy: 'month',
        includeStats: true,
        limit: 5,
      });
      expect(series.data).toHaveLength(1);
      expect(series.data[0]?.date).toBe('2026-01');
      expect(series.data[0]?.income).toBe(3000);
      expect(series.data[0]?.expenses).toBe(120);
      expect(series.stats?.totalIncome).toBe(3000);
      expect(series.stats?.totalExpenses).toBe(120);
      expect(series.currencyCodes).toEqual(['USD']);

      const otherCurrency = await getSpendingTimeSeriesByContract({
        userId: ownerId,
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        groupBy: 'month',
        currencyCode: 'GBP',
      });
      expect(otherCurrency).toEqual({ currencyCodes: ['USD'], data: [] });

      const noPounds = await getTopMerchantsByContract({ userId: ownerId, currencyCode: 'GBP' });
      expect(noPounds.merchants).toEqual([]);
    },
  );

  financeIntegrationTest(
    'aggregates every matching transaction before limiting chart buckets',
    async () => {
      await seedTransactions(
        ownerId,
        Array.from({ length: 201 }, (_, index) => ({
          accountId,
          amount: -1,
          description: `Daily purchase ${index}`,
          merchantName: 'Daily Merchant',
          postedOn: '2026-03-15',
        })),
      );

      const result = await getSpendingTimeSeriesByContract({
        userId: ownerId,
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
        groupBy: 'day',
        limit: 30,
        includeStats: true,
      });

      expect(result.data).toEqual([
        expect.objectContaining({ date: '2026-03-15', expenses: 201, count: 201 }),
      ]);
      expect(result.stats?.totalExpenses).toBe(201);
    },
  );

  financeIntegrationTest('charts more buckets than a page of transactions holds', async () => {
    const day = (index: number) =>
      new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10);
    await seedTransactions(
      ownerId,
      Array.from({ length: 250 }, (_, index) => ({
        accountId,
        amount: -1,
        description: `Day ${index}`,
        merchantName: 'Daily Merchant',
        postedOn: day(index),
      })),
    );

    const result = await getSpendingTimeSeriesByContract({
      userId: ownerId,
      dateFrom: '2025-01-01',
      dateTo: '2025-12-31',
      groupBy: 'day',
      limit: 4000,
    });

    expect(result.data).toHaveLength(250);
  });
});
