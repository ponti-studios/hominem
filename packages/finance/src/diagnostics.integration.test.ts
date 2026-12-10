import { db } from '@hominem/db/core';
import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import { findTransferPairs, getValidationGates } from './diagnostics';
import { createAccount } from './index';
import { seedTransaction } from './test/factory';
import { financeIntegrationTest } from './test/fixtures';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

describeIntegration('finance diagnostics integration', () => {
  let ownerId: string;
  let otherUserId: string;
  let checkingId: string;
  let savingsId: string;

  financeIntegrationTest.beforeEach(async ({ financeFixture }) => {
    ownerId = financeFixture.ownerId;
    otherUserId = financeFixture.otherUserId;

    const checking = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Checking',
      accountType: 'checking',
    });
    checkingId = checking.id;
    const savings = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Savings',
      accountType: 'savings',
    });
    savingsId = savings.id;
    await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Empty',
      accountType: 'cash',
    });
  });

  const move = async (
    amount: number,
    outOn: string,
    inOn: string,
    types: { out: 'debit' | 'transfer'; in: 'credit' | 'transfer' } = {
      out: 'debit',
      in: 'credit',
    },
  ) => {
    await seedTransaction({
      userId: ownerId,
      accountId: checkingId,
      amount: -amount,
      transactionType: types.out,
      description: `Out ${amount} ${outOn}`,
      postedOn: outOn,
    });
    await seedTransaction({
      userId: ownerId,
      accountId: savingsId,
      amount,
      transactionType: types.in,
      description: `In ${amount} ${inOn}`,
      postedOn: inOn,
    });
  };

  financeIntegrationTest('asks about money that left one account for another', async () => {
    await move(500, '2026-03-01', '2026-03-02');
    // Only one side marked: the other still counts, so it's worth asking.
    await move(300, '2026-03-05', '2026-03-05', { out: 'transfer', in: 'credit' });
    // Nothing to ask: both marked, too small, or too far apart.
    await move(400, '2026-03-01', '2026-03-01', { out: 'transfer', in: 'transfer' });
    await move(5, '2026-03-01', '2026-03-01');
    await move(700, '2026-03-01', '2026-03-10');
    // Two withdrawals of the same amount are not money moving.
    for (const accountId of [checkingId, savingsId]) {
      await seedTransaction({
        userId: ownerId,
        accountId,
        amount: -90,
        transactionType: 'debit',
        description: 'Two bills',
        postedOn: '2026-03-01',
      });
    }

    const pairs = await findTransferPairs({ userId: ownerId });
    expect(pairs.map((pair) => pair.absoluteAmount)).toEqual([300, 500]);
    expect([pairs[0]?.from.markedTransfer, pairs[0]?.to.markedTransfer]).toEqual([true, false]);
    expect(pairs[1]?.from).toMatchObject({ accountName: 'Checking', amount: -500 });
    expect(pairs[1]?.to).toMatchObject({ accountName: 'Savings', amount: 500 });

    await expect(findTransferPairs({ userId: ownerId, windowDays: -1 })).rejects.toThrow(
      /windowDays/,
    );
  });

  financeIntegrationTest('asks about paying off a card, not about buying on it', async () => {
    const card = await createAccount({
      currencyCode: 'USD',
      userId: ownerId,
      name: 'Visa',
      accountType: 'credit_card',
    });
    for (const [accountId, amount] of [
      [card.id, -150],
      [savingsId, 150],
      [checkingId, -600],
      [card.id, 600],
    ] as const) {
      await seedTransaction({
        userId: ownerId,
        accountId,
        amount,
        description: `Row ${amount}`,
        postedOn: '2026-03-01',
      });
    }

    const pairs = await findTransferPairs({ userId: ownerId });
    expect(pairs.map((pair) => pair.absoluteAmount)).toEqual([600]);
  });

  financeIntegrationTest('asks about each transaction once, with its closest match', async () => {
    await move(200, '2026-03-01', '2026-03-01');
    await move(200, '2026-03-03', '2026-03-03');

    const pairs = await findTransferPairs({ userId: ownerId });
    expect(pairs.map((pair) => [pair.from.postedOn, pair.to.postedOn])).toEqual([
      ['2026-03-03', '2026-03-03'],
      ['2026-03-01', '2026-03-01'],
    ]);
  });

  financeIntegrationTest('stops asking once answered', async () => {
    await move(500, '2026-03-01', '2026-03-01');
    await move(250, '2026-03-01', '2026-03-01');
    const [yes, no] = await findTransferPairs({ userId: ownerId });
    if (!yes || !no) throw new Error('expected two questions');

    for (const [id, counterpartId] of [
      [yes.from.transactionId, yes.to.transactionId],
      [yes.to.transactionId, yes.from.transactionId],
    ]) {
      await db
        .updateTable('app.financeTransactions')
        .set({ counterpartId, transactionType: 'transfer' })
        .where('id', '=', id)
        .execute();
    }
    const [firstTransactionId, secondTransactionId] = [
      no.from.transactionId,
      no.to.transactionId,
    ].sort();
    await db
      .insertInto('app.financeTransferDismissals')
      .values({ userId: ownerId, firstTransactionId, secondTransactionId })
      .execute();

    expect(await findTransferPairs({ userId: ownerId })).toEqual([]);
  });

  financeIntegrationTest(
    'reports duplicates, sign violations, empty accounts, and coverage',
    async () => {
      await seedTransaction({
        userId: ownerId,
        accountId: checkingId,
        amount: -4.5,
        transactionType: 'debit',
        description: 'Coffee',
        postedOn: '2026-03-01',
      });
      await seedTransaction({
        userId: ownerId,
        accountId: checkingId,
        amount: -4.5,
        transactionType: 'debit',
        description: 'COFFEE',
        postedOn: '2026-03-01',
      });
      await seedTransaction({
        userId: ownerId,
        accountId: checkingId,
        amount: 50,
        transactionType: 'debit',
        description: 'Mis-signed',
        postedOn: '2026-03-02',
      });
      await seedTransaction({
        userId: ownerId,
        accountId: savingsId,
        amount: -25,
        transactionType: 'credit',
        description: 'Also mis-signed',
        postedOn: '2026-03-02',
      });
      await seedTransaction({
        userId: ownerId,
        accountId: savingsId,
        amount: -10,
        transactionType: 'debit',
        description: 'Clean',
        postedOn: '2026-03-03',
      });

      const gates = await getValidationGates(ownerId);
      expect(gates.totalTransactions).toBe(5);
      expect(gates.orphanTransactions).toBe(0);
      expect(gates.accountsWithNoTransactions).toEqual([
        { accountId: expect.any(String), accountName: 'Empty' },
      ]);
      expect(gates.duplicateGroupCount).toBe(1);
      expect(gates.duplicateGroups).toEqual([
        {
          accountId: checkingId,
          accountName: 'Checking',
          postedOn: '2026-03-01',
          absoluteAmount: 4.5,
          currencyCode: 'USD',
          description: 'coffee',
          count: 2,
        },
      ]);
      expect(gates.signViolationCount).toBe(2);
      expect(gates.signViolations.map((entry) => entry.amount)).toEqual([50, -25]);
      expect(gates.uncategorizedTransactions).toBe(5);
    },
  );

  financeIntegrationTest('scopes gates and pairs to the current user', async () => {
    await seedTransaction({
      userId: ownerId,
      accountId: checkingId,
      amount: 50,
      transactionType: 'debit',
      description: 'Mis-signed',
      postedOn: '2026-03-02',
    });
    const stranger = await createAccount({
      currencyCode: 'USD',
      userId: otherUserId,
      name: 'Stranger',
      accountType: 'checking',
    });
    await seedTransaction({
      accountId: stranger.id,
      userId: otherUserId,
      amount: -25,
      transactionType: 'credit',
      description: 'Stranger violation',
      postedOn: '2026-03-02',
    });

    const ownerGates = await getValidationGates(ownerId);
    expect(ownerGates.signViolationCount).toBe(1);
    expect(ownerGates.signViolations.map((entry) => entry.amount)).toEqual([50]);

    const gates = await getValidationGates(otherUserId);
    expect(gates.totalTransactions).toBe(1);
    expect(gates.signViolationCount).toBe(1);
    expect(gates.signViolations.map((entry) => entry.amount)).toEqual([-25]);
    expect(await findTransferPairs({ userId: otherUserId })).toEqual([]);
  });
});
