import { randomUUID } from 'node:crypto';

import { db } from '@hominem/db/core';
import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import {
  appendProviderTransactions,
  createAccount,
  createTransaction,
  insertTransaction,
  postReconciliationAdjustment,
  updateTransaction,
  upsertSheetTransaction,
} from './index';
import { financeIntegrationTest } from './test/fixtures';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

async function money(id: string) {
  return db
    .selectFrom('app.financeTransactions')
    .select([
      'originalAmountMinor',
      'originalCurrency',
      'accountAmountMinor',
      'accountCurrency',
      'needsReview',
      'reviewReason',
    ])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
}

const filled = (original: [string, string], account: [string, string] = original) => ({
  originalAmountMinor: original[0],
  originalCurrency: original[1],
  accountAmountMinor: account[0],
  accountCurrency: account[1],
  needsReview: false,
  reviewReason: null,
});

describeIntegration('transaction money columns', () => {
  let userId: string;
  let accountId: string;

  financeIntegrationTest.beforeEach(async ({ financeFixture }) => {
    userId = financeFixture.ownerId;
    const account = await createAccount({
      currencyCode: 'USD',
      userId,
      name: 'Checking',
      accountType: 'depository',
    });
    accountId = account.id;
  });

  const insert = (amount: number, currencyCode = 'USD', source: string | null = 'plaid') =>
    insertTransaction({
      userId,
      accountId,
      amount,
      currencyCode,
      source,
      externalId: randomUUID(),
      description: 'Row',
      postedOn: '2026-02-01',
    });

  financeIntegrationTest('are filled on create and refilled on update', async () => {
    const created = await createTransaction({
      userId,
      accountId,
      amount: -12.34,
      currencyCode: 'USD',
    });
    expect(await money(created.id)).toEqual(filled(['-1234', 'USD']));
    expect(created.originalAmountMinor).toBe('-1234');

    await updateTransaction(created.id, userId, { amount: -5 });
    expect(await money(created.id)).toEqual(filled(['-500', 'USD']));
  });

  financeIntegrationTest('follow the account when a transaction moves', async () => {
    const row = await insert(-5);
    const sterling = await createAccount({
      currencyCode: 'GBP',
      userId,
      name: 'Sterling',
      accountType: 'depository',
    });

    await updateTransaction(row.id, userId, { accountId: sterling.id });

    expect(await money(row.id)).toMatchObject({
      accountAmountMinor: null,
      accountCurrency: null,
      needsReview: true,
      reviewReason: 'differs_from_account_currency',
    });
  });

  financeIntegrationTest('flag rows that cannot be filled', async () => {
    const foreign = await insert(-5, 'GBP');
    const fractionalYen = await insert(-100.5, 'JPY');
    const unknown = await insert(-5, 'ZZZ');
    const manual = await insert(-5, 'USD', 'manual');

    expect(await money(foreign.id)).toMatchObject({
      originalAmountMinor: '-500',
      reviewReason: 'differs_from_account_currency',
    });
    expect(await money(fractionalYen.id)).toMatchObject({
      originalAmountMinor: null,
      reviewReason: 'too_many_decimals',
    });
    expect(await money(unknown.id)).toMatchObject({
      originalCurrency: null,
      reviewReason: 'unknown_currency',
    });
    expect(await money(manual.id)).toMatchObject({
      accountAmountMinor: '-500',
      needsReview: true,
      reviewReason: 'unvalidated_source',
    });
  });

  financeIntegrationTest('take the account amount from a settled import', async () => {
    const row = {
      postedOn: '2026-02-01',
      account: accountId,
      description: 'Train',
      amountCents: -1000,
      currencyCode: 'GBP',
      source: 'copilot-money',
      externalId: randomUUID(),
      settledAmountCents: 1234,
      settledCurrencyCode: 'USD',
    };
    await db
      .updateTable('app.financeAccounts')
      .set({ allowedCurrencies: ['GBP'] })
      .where('id', '=', accountId)
      .execute();

    const { id } = await upsertSheetTransaction(userId, row);
    expect(await money(id)).toEqual(filled(['-1000', 'GBP'], ['-1234', 'USD']));

    await upsertSheetTransaction(userId, { ...row, settledAmountCents: 1300 });
    expect(await money(id)).toEqual(filled(['-1000', 'GBP'], ['-1300', 'USD']));
  });

  financeIntegrationTest('flag a settled amount that disagrees', async () => {
    const { id } = await upsertSheetTransaction(userId, {
      postedOn: '2026-02-01',
      account: accountId,
      description: 'Coffee',
      amountCents: -500,
      currencyCode: 'USD',
      source: 'copilot-money',
      externalId: randomUUID(),
      settledAmountCents: 600,
      settledCurrencyCode: 'USD',
    });

    expect(await money(id)).toMatchObject({
      accountAmountMinor: null,
      reviewReason: 'settled_amount_mismatch',
    });
  });

  financeIntegrationTest('follow a pending bank row as it posts', async () => {
    const feed = {
      postedOn: '2026-02-01',
      account: accountId,
      description: 'Hotel',
      currencyCode: 'USD',
      source: 'plaid',
      externalId: 'pending-1',
    };
    const read = async () => {
      const row = await db
        .selectFrom('app.financeTransactions')
        .select('id')
        .where('userId', '=', userId)
        .executeTakeFirstOrThrow();
      return money(row.id);
    };

    await appendProviderTransactions(userId, {
      transactions: [{ ...feed, amountCents: -1000, pending: true }],
    });
    expect(await read()).toEqual(filled(['-1000', 'USD']));

    await appendProviderTransactions(userId, {
      transactions: [{ ...feed, amountCents: -1200, pending: false }],
    });
    expect(await read()).toEqual(filled(['-1200', 'USD']));
  });

  financeIntegrationTest('are filled on a balance adjustment', async () => {
    const result = await postReconciliationAdjustment({
      userId,
      accountId,
      targetBalance: 25,
      date: '2026-02-01',
    });

    expect(await money(result.transactionId ?? '')).toEqual(filled(['2500', 'USD']));
  });
});
