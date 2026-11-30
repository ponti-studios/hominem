import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import {
  createAccount,
  createTransaction,
  deleteTransaction,
  insertTransaction,
  listCopilotExternalIds,
  queryTransactions,
  updateTransaction,
} from './index';
import { financeIntegrationTest } from './test/fixtures';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

describeIntegration('finance transactions integration', () => {
  let ownerId: string;
  let otherUserId: string;
  let ownerAccountId: string;

  financeIntegrationTest.beforeEach(async ({ financeFixture }) => {
    ownerId = financeFixture.ownerId;
    otherUserId = financeFixture.otherUserId;

    const account = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Checking',
      accountType: 'depository',
    });
    ownerAccountId = account.id;
  });

  financeIntegrationTest('creates and queries transactions with stable sort', async () => {
    const first = await createTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: ownerAccountId,
      amount: 20,
      description: 'Older',
      postedOn: '2026-01-01',
    });

    const second = await createTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: ownerAccountId,
      amount: 10,
      description: 'Newer',
      postedOn: '2026-02-01',
    });

    const ordered = await queryTransactions(ownerId);
    expect(ordered).toHaveLength(2);
    expect(ordered[0]?.id).toBe(second.id);
    expect(ordered[1]?.id).toBe(first.id);
  });

  financeIntegrationTest('enforces owner scope on update/delete', async () => {
    const created = await createTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: ownerAccountId,
      amount: 42,
      description: 'Protected tx',
      postedOn: '2026-01-10',
    });

    const deniedUpdate = await updateTransaction(created.id, otherUserId, {
      description: 'hijacked',
    });
    expect(deniedUpdate).toBeNull();

    const deniedDelete = await deleteTransaction(created.id, otherUserId);
    expect(deniedDelete).toBe(false);

    const stillOwned = await queryTransactions(ownerId);
    expect(stillOwned).toHaveLength(1);
    expect(stillOwned[0]?.description).toBe('Protected tx');
  });

  financeIntegrationTest("refuses a transaction on another user's account", async () => {
    await expect(
      insertTransaction({
        currencyCode: 'USD',
        userId: otherUserId,
        accountId: ownerAccountId,
        amount: -1,
        description: 'Borrowed account',
        postedOn: '2026-02-01',
        source: 'plaid',
      }),
    ).rejects.toThrow('finance_transactions_account_owner_fkey');
  });

  financeIntegrationTest('lists only copilot-sourced external ids for the user', async () => {
    await insertTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: ownerAccountId,
      amount: -5,
      description: 'Copilot row',
      postedOn: '2026-02-01',
      source: 'copilot-money',
      externalId: 'copilot-ext-1',
    });
    await insertTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: ownerAccountId,
      amount: -6,
      description: 'Backfilled row',
      postedOn: '2026-02-02',
      source: 'hominem',
      externalId: 'old-ext-1',
    });
    const otherAccount = await createAccount({
      currencyCode: 'USD',
      userId: otherUserId,
      name: 'Other checking',
      accountType: 'depository',
    });
    await insertTransaction({
      currencyCode: 'USD',
      userId: otherUserId,
      accountId: otherAccount.id,
      amount: -7,
      description: 'Foreign row',
      postedOn: '2026-02-03',
      source: 'copilot-money',
      externalId: 'copilot-ext-2',
    });

    await expect(listCopilotExternalIds(ownerId)).resolves.toEqual(new Set(['copilot-ext-1']));
  });
});
