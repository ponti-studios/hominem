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
const refundId = 'b4010006-0000-4000-8000-000000000003';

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
    {
      id: refundId,
      accountId: accountA,
      amount: -20,
      description: 'To savings',
      merchantName: null,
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

  it('keeps a linked transfer a transfer when only its note changes', async () => {
    await postJson(app, '/api/finance/transactions/transfer/pair', { ids: [incomeId, refundId] });
    await postJson(app, '/api/finance/transactions/update', {
      id: incomeId,
      data: { amount: 20, notes: 'Rent pot' },
    });
    expect((await transactionsByIds([incomeId]))[0]).toMatchObject({
      counterpartId: refundId,
      notes: 'Rent pot',
      transactionType: 'transfer',
    });
  });

  it('adds a transaction in the currency of its account and reads it back', async () => {
    const created = await postJson(app, '/api/finance/transactions/create', {
      accountId: accountA,
      amount: -4.5,
      categoryId,
      date: '2026-11-12',
      description: '  Flat white ',
      notes: 'With Ana',
    });
    expect(created.status).toBe(201);
    const { id } = z.object({ id: z.uuid() }).parse(await created.json());

    const found = await app.request(`/api/finance/transactions/get?id=${id}`);
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({
      accountId: accountA,
      accountName: 'Checking',
      amount: -4.5,
      categoryName: 'Dining',
      currencyCode: 'USD',
      description: 'Flat white',
      notes: 'With Ana',
      postedOn: '2026-11-12',
      transactionType: 'debit',
    });
    expect((await transactionsByIds([id]))[0]).toMatchObject({
      categorySetBy: 'person',
      notesSetBy: 'person',
    });
  });

  it('rejects an empty amount, and accounts or transactions that are not yours', async () => {
    const input = { accountId: accountA, amount: -1, date: '2026-11-12', description: 'Tea' };
    const create = (body: object) => postJson(app, '/api/finance/transactions/create', body);
    expect((await create({ ...input, amount: 0 })).status).toBe(400);
    expect((await create({ ...input, accountId: crypto.randomUUID() })).status).toBe(404);
    expect((await create({ ...input, categoryId: crypto.randomUUID() })).status).toBe(404);

    const stranger = financeTestApp('transactions', transactionsRoutes, crypto.randomUUID());
    const hidden = await stranger.request(`/api/finance/transactions/get?id=${expenseId}`);
    expect(hidden.status).toBe(404);
  });
});
