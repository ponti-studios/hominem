import {
  removeUsers,
  resetUsers,
  seedAccounts,
  seedCategory,
  seedTransactions,
} from '@hominem/finance-services/test/factory';
import { latestLiveRulebook, transactionsByIds } from '@hominem/finance-services/test/readers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { financeTestApp } from '../../testkit/fixtures/finance-rpc';
import { postJson } from '../../testkit/rpc-test-app';
import { transactionsRoutes } from './finance.transactions';

const userId = 'b4010001-0000-4000-8000-000000000001';
const accountA = 'b4010003-0000-4000-8000-000000000001';
const accountB = 'b4010003-0000-4000-8000-000000000002';
const categoryId = 'b4010005-0000-4000-8000-000000000001';
const expenseId = 'b4010006-0000-4000-8000-000000000001';
const incomeId = 'b4010006-0000-4000-8000-000000000002';
const lego = 'b4010006-0000-4000-8000-000000000003';
const costco = 'b4010006-0000-4000-8000-000000000004';
const costcoAgain = 'b4010006-0000-4000-8000-000000000005';
const payback = 'b4010006-0000-4000-8000-000000000006';
const incomeCategory = 'b4010005-0000-4000-8000-000000000002';
const sortSchema = z.object({
  groups: z.array(
    z.object({
      suggestions: z.array(z.string()),
      transactions: z.array(z.object({ id: z.string() })),
    }),
  ),
});

const app = financeTestApp('transactions', transactionsRoutes, userId);

beforeAll(async () => {
  await resetUsers(userId);
  await seedAccounts(userId, [
    { id: accountA, name: 'Checking' },
    { id: accountB, name: 'Savings' },
  ]);
  await seedCategory({ id: categoryId, userId, name: 'Dining' });
  await seedTransactions(userId, [
    {
      id: expenseId,
      accountId: accountA,
      amount: -20,
      description: 'Coffee Shop',
      merchantName: 'Coffee Shop',
      postedOn: '2026-11-10',
    },
    {
      id: incomeId,
      accountId: accountB,
      amount: 20,
      description: 'Transfer from Checking',
      merchantName: 'Coffee Shop',
      postedOn: '2026-11-10',
    },
  ]);
});

afterAll(() => removeUsers(userId));

describe('finance transaction management', () => {
  it('saves selected categories immediately and learns suggestion-only merchant rules', async () => {
    const response = await postJson(app, '/api/finance/transactions/batch', {
      ids: [expenseId],
      action: { action: 'category', categoryId },
    });
    expect(response.status).toBe(200);

    const [stored] = await transactionsByIds([expenseId]);
    expect(stored?.categoryId).toBe(categoryId);

    const rulebook = await latestLiveRulebook(userId);
    expect(rulebook?.contents).toHaveProperty(
      'merchantRules',
      expect.arrayContaining([{ merchant: 'Coffee Shop', category: 'Dining', tags: [] }]),
    );
  });

  it('links matching transactions and restores their original types when unlinked', async () => {
    const linked = await postJson(app, '/api/finance/transactions/transfer/pair', {
      ids: [expenseId, incomeId],
    });
    expect(linked.status).toBe(200);
    expect(await transactionsByIds([expenseId, incomeId])).toMatchObject([
      { id: expenseId, counterpartId: incomeId, transactionType: 'transfer' },
      { id: incomeId, counterpartId: expenseId, transactionType: 'transfer' },
    ]);

    const unlinked = await postJson(app, '/api/finance/transactions/transfer/unlink', {
      id: expenseId,
    });
    expect(unlinked.status).toBe(200);
    expect(await transactionsByIds([expenseId, incomeId])).toMatchObject([
      { id: expenseId, counterpartId: null, transactionType: 'debit' },
      { id: incomeId, counterpartId: null, transactionType: 'credit' },
    ]);
  });

  it('keeps a leg that was already a transfer when the link is undone', async () => {
    await postJson(app, '/api/finance/transactions/transfer/pair', {
      ids: [expenseId, incomeId],
    });
    const unlinked = await postJson(app, '/api/finance/transactions/transfer/unlink', {
      id: expenseId,
      keepAsTransfer: [incomeId],
    });
    expect(unlinked.status).toBe(200);
    expect(await transactionsByIds([expenseId, incomeId])).toMatchObject([
      { id: expenseId, counterpartId: null, transactionType: 'debit' },
      { id: incomeId, counterpartId: null, transactionType: 'transfer' },
    ]);
    // Put it back the way the next tests expect it.
    await postJson(app, '/api/finance/transactions/transfer/pair', {
      ids: [expenseId, incomeId],
    });
    await postJson(app, '/api/finance/transactions/transfer/unlink', { id: expenseId });
  });

  it('groups what has no category by merchant, files it and takes it back', async () => {
    await seedTransactions(userId, [
      {
        id: lego,
        accountId: accountA,
        amount: -150,
        merchantName: 'LEGO Store',
        postedOn: '2026-12-06',
      },
      {
        id: costco,
        accountId: accountA,
        amount: -200,
        merchantName: 'Costco',
        postedOn: '2026-12-05',
      },
      {
        id: costcoAgain,
        accountId: accountA,
        amount: -50,
        merchantName: 'COSTCO',
        postedOn: '2026-12-01',
      },
    ]);
    const list = async () => {
      const response = await app.request('/api/finance/transactions/sort');
      return sortSchema.parse(await response.json()).groups;
    };
    const before = await list();
    expect(before.slice(0, 2).map((group) => group.transactions.map(({ id }) => id))).toEqual([
      [costco, costcoAgain],
      [lego],
    ]);

    const filed = await postJson(app, '/api/finance/transactions/sort', {
      ids: [costco],
      categoryId,
    });
    expect(filed.status).toBe(200);
    const undo = await filed.json();
    const after = await list();
    const rest = after.find((group) => group.transactions.some(({ id }) => id === costcoAgain));
    // Where you put it last time is the first guess next time.
    expect(rest?.suggestions[0]).toBe(categoryId);
    expect(rest?.transactions).toHaveLength(1);

    const undone = await postJson(app, '/api/finance/transactions/sort/undo', undo);
    expect(await undone.json()).toEqual({ restored: 1 });
    expect(await transactionsByIds([costco])).toMatchObject([{ id: costco, categoryId: null }]);
  });

  it('guesses income for money coming in from someone new', async () => {
    await seedCategory({ id: incomeCategory, userId, name: 'Income' });
    await seedTransactions(userId, [
      {
        id: payback,
        accountId: accountA,
        amount: 60,
        merchantName: 'Venmo from Jess',
        postedOn: '2026-12-09',
      },
    ]);
    const response = await app.request('/api/finance/transactions/sort');
    const { groups } = sortSchema.parse(await response.json());
    const suggestionsFor = (id: string) =>
      groups.find((group) => group.transactions.some((row) => row.id === id))?.suggestions;
    expect(suggestionsFor(payback)?.[0]).toBe(incomeCategory);
    expect(suggestionsFor(lego)).not.toContain(incomeCategory);
  });

  it('updates transaction details using the stored debit and credit types', async () => {
    const response = await postJson(app, '/api/finance/transactions/update', {
      id: expenseId,
      data: { amount: -25, merchantName: 'Coffee Shop', date: '2026-11-11' },
    });
    expect(response.status).toBe(200);
    const [updated] = await transactionsByIds([expenseId]);
    expect(Number(updated?.amount)).toBe(-25);
    expect(updated?.transactionType).toBe('debit');
  });

  it('marks only the fields an edit actually changes as set by a person', async () => {
    const [before] = await transactionsByIds([incomeId]);
    const unchanged = await postJson(app, '/api/finance/transactions/update', {
      id: incomeId,
      data: { notes: before?.notes ?? null, categoryId: before?.categoryId ?? null, tagIds: [] },
    });
    expect(unchanged.status).toBe(200);
    expect((await transactionsByIds([incomeId]))[0]).toMatchObject({
      categorySetBy: null,
      notesSetBy: null,
      tagsSetBy: null,
    });

    const changed = await postJson(app, '/api/finance/transactions/update', {
      id: incomeId,
      data: { notes: 'Paid back', categoryId },
    });
    expect(changed.status).toBe(200);
    expect((await transactionsByIds([incomeId]))[0]).toMatchObject({
      categorySetBy: 'person',
      notesSetBy: 'person',
      tagsSetBy: null,
    });
  });
});
