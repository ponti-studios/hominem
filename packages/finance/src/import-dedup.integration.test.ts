import { db } from '@hominem/db/core';
import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import { applyCopilotImportBatch } from './import/apply-import-plan';
import { createCopilotImportPlan, updatePlanSelection } from './import/create-import-plan';
import { resolveCopilotAccounts } from './import/resolve-copilot-accounts';
import { createAccount, insertTransaction, listTransactionCompositeKeys } from './index';
import { financeIntegrationTest } from './test/fixtures';
import { parsedRow } from './test/rows';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

describeIntegration('finance import composite dedup integration', () => {
  let ownerId: string;
  let checkingId: string;

  financeIntegrationTest.beforeEach(async ({ financeFixture }) => {
    ownerId = financeFixture.ownerId;

    const account = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Checking',
      accountType: 'checking',
    });
    checkingId = account.id;

    await insertTransaction({
      currencyCode: 'USD',
      userId: ownerId,
      accountId: checkingId,
      amount: -42.5,
      description: 'Blue Bottle',
      postedOn: '2026-03-05',
    });
  });

  financeIntegrationTest(
    'deselects ledger rows at plan time and refuses them at apply time',
    async () => {
      const rows = [
        parsedRow(2),
        parsedRow(3, {
          amount: '9.00',
          name: 'Croissant',
          category: 'Food',
          parentCategory: 'Cafes',
        }),
      ];
      const snapshots = [{ id: checkingId, name: 'Checking', mask: null, csvImportKey: null }];
      const resolution = resolveCopilotAccounts(rows, snapshots);
      const plan = createCopilotImportPlan(rows, resolution, new Set(), {
        existingCompositeKeys: await listTransactionCompositeKeys(ownerId),
      });

      expect(plan.transactions.map((transaction) => transaction.selected)).toEqual([false, true]);
      expect(plan.stats).toMatchObject({ total: 2, selected: 1, skipped: 1 });

      // Even when re-selected after planning, the ledger row must not import twice.
      const forced = plan.transactions.map((transaction) => ({ ...transaction, selected: true }));
      const first = await applyCopilotImportBatch({
        currencyCode: 'USD',
        userId: ownerId,
        plan,
        transactions: forced,
      });
      expect(first).toMatchObject({ created: 1, skipped: 1 });

      const second = await applyCopilotImportBatch({
        currencyCode: 'USD',
        userId: ownerId,
        plan,
        transactions: forced,
      });
      expect(second).toMatchObject({ created: 0, skipped: 2 });

      const keys = await listTransactionCompositeKeys(ownerId);
      expect(keys.has(`${checkingId}|2026-03-05|42.50|blue bottle`)).toBe(true);
      expect(keys.has(`${checkingId}|2026-03-05|9.00|croissant`)).toBe(true);
      expect(keys.size).toBe(2);
    },
  );

  financeIntegrationTest(
    'imports duplicate occurrences split across sequential batches',
    async () => {
      const rows = [
        parsedRow(2, { amount: '5.00', name: 'Gum' }),
        parsedRow(3, { amount: '5.00', name: 'Gum' }),
      ];
      const snapshots = [{ id: checkingId, name: 'Checking', mask: null, csvImportKey: null }];
      const resolution = resolveCopilotAccounts(rows, snapshots);
      const plan = createCopilotImportPlan(rows, resolution);
      expect(plan.transactions.map((transaction) => transaction.selected)).toEqual([true, true]);

      const first = await applyCopilotImportBatch({
        currencyCode: 'USD',
        userId: ownerId,
        plan,
        transactions: [plan.transactions[0]],
      });
      const second = await applyCopilotImportBatch({
        currencyCode: 'USD',
        userId: ownerId,
        plan,
        transactions: [plan.transactions[1]],
      });
      expect(first).toMatchObject({ created: 1, skipped: 0 });
      expect(second).toMatchObject({ created: 1, skipped: 0 });
    },
  );

  financeIntegrationTest('honors an explicit user override of a ledger duplicate', async () => {
    const rows = [parsedRow(2)];
    const snapshots = [{ id: checkingId, name: 'Checking', mask: null, csvImportKey: null }];
    const resolution = resolveCopilotAccounts(rows, snapshots);
    const plan = createCopilotImportPlan(rows, resolution, new Set(), {
      existingCompositeKeys: await listTransactionCompositeKeys(ownerId),
    });
    expect(plan.transactions[0]).toMatchObject({ selected: false, ledgerDuplicate: true });

    const confirmed = updatePlanSelection(plan, new Set([plan.transactions[0]?.rowId ?? '']));
    const result = await applyCopilotImportBatch({
      currencyCode: 'USD',
      userId: ownerId,
      plan: confirmed,
      transactions: confirmed.transactions,
    });
    expect(result).toMatchObject({ created: 1, skipped: 0 });
  });

  financeIntegrationTest('creates accounts and rows in the currency of the file', async () => {
    const rows = [parsedRow(2, { account: 'Pounds' })];
    const plan = createCopilotImportPlan(rows, resolveCopilotAccounts(rows, []));

    await applyCopilotImportBatch({
      userId: ownerId,
      currencyCode: 'GBP',
      plan,
      transactions: plan.transactions,
    });

    const saved = await db
      .selectFrom('app.financeTransactions as t')
      .innerJoin('app.financeAccounts as a', 'a.id', 't.accountId')
      .select(['t.currencyCode as transactionCurrency', 'a.currencyCode as accountCurrency'])
      .where('t.userId', '=', ownerId)
      .where('a.name', '=', 'Pounds')
      .execute();
    expect(saved).toEqual([{ transactionCurrency: 'GBP', accountCurrency: 'GBP' }]);
  });

  financeIntegrationTest('rejects a file in another currency than its account', async () => {
    const rows = [parsedRow(2, { amount: '7.00', name: 'Scone' })];
    const snapshots = [{ id: checkingId, name: 'Checking', mask: null, csvImportKey: null }];
    const plan = createCopilotImportPlan(rows, resolveCopilotAccounts(rows, snapshots));

    await expect(
      applyCopilotImportBatch({
        userId: ownerId,
        currencyCode: 'GBP',
        plan,
        transactions: plan.transactions,
      }),
    ).rejects.toThrow('currency_mismatch');
    expect((await listTransactionCompositeKeys(ownerId)).size).toBe(1);
  });

  financeIntegrationTest(
    'assigns categories and tags when the account is created by the same import',
    async () => {
      const rows = [
        parsedRow(2, {
          account: 'New Account',
          category: 'Coffee',
          parentCategory: 'Food',
          tags: ['weekly'],
        }),
      ];
      const resolution = resolveCopilotAccounts(rows, []);
      const plan = createCopilotImportPlan(rows, resolution);
      const selected = plan.transactions;

      const result = await applyCopilotImportBatch({
        currencyCode: 'USD',
        userId: ownerId,
        plan,
        transactions: selected,
      });
      const transaction = await db
        .selectFrom('app.financeTransactions')
        .select(['id', 'accountId'])
        .where('userId', '=', ownerId)
        .where('accountId', '!=', checkingId)
        .executeTakeFirstOrThrow();
      const assignments = await db
        .selectFrom('app.tagAssignments as assignment')
        .innerJoin('app.tags as tag', 'tag.id', 'assignment.tagId')
        .select('tag.name')
        .where('assignment.entityId', '=', transaction.id)
        .where('tag.ownerUserid', '=', ownerId)
        .execute();

      expect(result).toMatchObject({ created: 1, skipped: 0 });
      expect(transaction.accountId).not.toBeNull();
      expect(assignments.map(({ name }) => name).sort()).toEqual(['Coffee', 'Food', 'weekly']);
    },
  );
});
