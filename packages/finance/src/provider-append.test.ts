import { randomUUID } from 'node:crypto';

import { db } from '@hominem/db/core';

import { appendProviderTransactions } from './provider-append';
import { computeSheetExternalId } from './sheet-import';
import {
  patchTransactions,
  removeUsers,
  seedAccount,
  seedTransaction,
  seedTransactions,
  seedUser,
} from './test/factory';
import { transactionsByIds } from './test/readers';

describe('appendProviderTransactions', () => {
  const userIds: string[] = [];
  afterAll(() => removeUsers(...userIds));

  it.each(['copilot-money', 'starling'])(
    'claims an edited %s import by its original ID instead of adding a twin',
    async (source) => {
      const user = await seedUser();
      userIds.push(user.id);
      const account = await seedAccount({ id: randomUUID(), userId: user.id, currencyCode: 'GBP' });
      const stored = await seedTransaction({
        userId: user.id,
        accountId: account.id,
        amount: -12,
        description: 'Bus fare',
        postedOn: '2026-11-20',
        currencyCode: 'GBP',
      });
      await patchTransactions([stored.id], {
        source,
        externalId: computeSheetExternalId('2026-11-01', account.id, 'Bus fare', -1000, 'GBP'),
      });
      const transactions = [
        {
          postedOn: '2026-11-01',
          account: account.id,
          description: 'Bus fare',
          amountCents: -1000,
          currencyCode: 'GBP',
          source: 'starling',
          externalId: 'feed-1',
        },
      ];

      for (const dryRun of [true, false, false]) {
        const result = await appendProviderTransactions(user.id, { transactions, dryRun });
        expect(result).toMatchObject({ created: 0, rejected: [] });
        expect(result.warnings).toHaveLength(1);
      }

      const [row] = await transactionsByIds([stored.id]);
      expect(row).toMatchObject({ externalId: 'feed-1', source: 'starling' });
      expect(Number(row.amount)).toBe(-12);
    },
  );

  it.each([false, true])(
    'claims a hand-imported pending row instead of leaving it stuck (still pending: %s)',
    async (stillPending) => {
      const user = await seedUser();
      userIds.push(user.id);
      const account = await seedAccount({ id: randomUUID(), userId: user.id, currencyCode: 'GBP' });
      const stored = await seedTransaction({
        userId: user.id,
        accountId: account.id,
        amount: -10,
        description: 'Bus fare',
        postedOn: '2026-11-01',
        currencyCode: 'GBP',
        pending: true,
      });
      await patchTransactions([stored.id], {
        source: 'copilot-money',
        externalId: computeSheetExternalId('2026-11-01', account.id, 'Bus fare', -1000, 'GBP'),
      });
      const transactions = [
        {
          postedOn: '2026-11-01',
          account: account.id,
          description: 'Bus fare',
          amountCents: -1000,
          currencyCode: 'GBP',
          source: 'starling',
          externalId: 'feed-1',
          pending: stillPending,
        },
      ];

      for (const dryRun of [true, false, false]) {
        const result = await appendProviderTransactions(user.id, { transactions, dryRun });
        expect(result).toMatchObject({ created: 0, rejected: [] });
      }

      const [row] = await transactionsByIds([stored.id]);
      expect(row).toMatchObject({ externalId: 'feed-1', pending: stillPending });
    },
  );

  it('re-matches instead of adding a twin when a concurrent sync claims the same stored row first', async () => {
    const user = await seedUser();
    userIds.push(user.id);
    const account = await seedAccount({ id: randomUUID(), userId: user.id, currencyCode: 'GBP' });
    const stored = await seedTransactions(
      user.id,
      Array.from({ length: 2 }, () => ({
        accountId: account.id,
        amount: -3,
        description: 'Coffee',
        postedOn: '2026-11-02',
        currencyCode: 'GBP',
      })),
    );
    await patchTransactions(
      stored.map((row) => row.id),
      { source: 'copilot-money', externalId: null },
    );
    const bankTransaction = (externalId: string) => ({
      postedOn: '2026-11-02',
      account: account.id,
      description: 'Coffee',
      amountCents: -300,
      currencyCode: 'GBP',
      source: 'starling',
      externalId,
    });

    // Both syncs read the same two look-alike rows and pick the first. Hold the second sync
    // just before its claim and let a rival sync run to completion, so the second one loses.
    const realTransaction = db.transaction.bind(db);
    let rivalRan = false;
    const spy = vi.spyOn(db, 'transaction').mockImplementation(() => {
      const builder = realTransaction();
      return Object.assign(Object.create(builder), {
        execute: async (callback: Parameters<typeof builder.execute>[0]) => {
          if (!rivalRan) {
            rivalRan = true;
            await appendProviderTransactions(user.id, {
              transactions: [bankTransaction('feed-rival')],
            });
          }
          return builder.execute(callback);
        },
      });
    });
    let result;
    try {
      result = await appendProviderTransactions(user.id, {
        transactions: [bankTransaction('feed-slow')],
      });
    } finally {
      spy.mockRestore();
    }

    expect(rivalRan).toBe(true);
    expect(result).toMatchObject({ created: 0, rejected: [] });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select('externalId')
      .where('userId', '=', user.id)
      .orderBy('externalId')
      .execute();
    expect(rows.map((row) => row.externalId)).toEqual(['feed-rival', 'feed-slow']);
  });
});
