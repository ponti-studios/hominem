import { db } from '@hominem/db/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  borrowedIds,
  leaks,
  ownerIds,
  seedLedgers,
  snapshot,
  type Ledgers,
} from '../../testkit/fixtures/finance-isolation';
import { starlingFeed } from '../../testkit/fixtures/finance-providers';
import { financeRpcUser } from '../../testkit/fixtures/finance-rpc';
import { createRpcTestApp, postJson } from '../../testkit/rpc-test-app';
import { financeRoutes } from './finance';

const OWNER = 'f3590000-0000-4000-8000-000000000003';
const STRANGER = 'f3590000-0000-4000-8000-000000000004';
const BASE = '/api/finance';
const MONTH = { from: '2026-11-01', to: '2026-11-30' };
const WINDOWS = { starling_since: '2026-01-01', plaid_since: '2026-01-01', until: '2026-11-28' };

const scalar = z.union([z.string(), z.number()]);
const querySchema = z.record(z.string(), z.union([scalar, z.array(scalar)]));

type Case = {
  route: `${'GET' | 'POST'} /${string}`;
  /** Replaces `:id` in the route. */
  id?: (ledgers: Ledgers) => string;
  /** The query string for a GET, the JSON body for a POST. */
  input?: (ledgers: Ledgers) => Record<string, unknown>;
  status: number;
  body?: Record<string, unknown> | unknown[];
  /** The owner's same read does come back with their data, so an empty answer means something. */
  ownerSees?: true;
};

const cases: Case[] = [
  { route: 'GET /accounts/list', status: 200, ownerSees: true },
  { route: 'GET /accounts/all', status: 200, ownerSees: true },
  { route: 'GET /accounts/get', input: ({ owner: o }) => ({ id: o.accountId }), status: 404 },
  {
    route: 'POST /accounts/update',
    input: ({ owner: o }) => ({ id: o.accountId, name: 'Taken' }),
    status: 404,
  },
  { route: 'POST /accounts/delete', input: ({ owner: o }) => ({ id: o.accountId }), status: 404 },
  { route: 'GET /transactions/options', status: 200, ownerSees: true },
  {
    // Creating a category touches only the caller's own rows, and answers with nothing of the owner's.
    route: 'POST /transactions/categories',
    input: () => ({ name: 'Groceries' }),
    status: 200,
    body: { name: 'Groceries', created: true },
  },
  { route: 'GET /transactions/list', status: 200, ownerSees: true },
  {
    route: 'GET /transactions/list',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    status: 200,
    body: { data: [] },
    ownerSees: true,
  },
  {
    route: 'GET /transactions/list',
    input: ({ owner: o }) => ({ account: o.accountId }),
    status: 200,
    body: { data: [] },
    ownerSees: true,
  },
  {
    route: 'GET /transactions/list',
    input: ({ owner: o }) => ({ transactionIds: [o.filedId, o.unfiledId] }),
    status: 200,
    body: { data: [] },
    ownerSees: true,
  },
  {
    route: 'GET /transactions/list',
    input: ({ owner: o }) => ({ tagIds: o.tagId }),
    status: 200,
    body: { data: [] },
    ownerSees: true,
  },
  {
    route: 'GET /transactions/list',
    input: ({ owner: o }) => ({ categoryName: o.categoryName }),
    status: 200,
    body: { data: [] },
    ownerSees: true,
  },
  {
    route: 'POST /transactions/update',
    input: ({ owner: o }) => ({ id: o.filedId, data: { description: 'Taken' } }),
    status: 404,
  },
  {
    route: 'POST /transactions/update',
    input: ({ owner: o, stranger: s }) => ({
      id: s.transactionId,
      data: { accountId: o.accountId },
    }),
    status: 404,
  },
  {
    route: 'POST /transactions/update',
    input: ({ owner: o, stranger: s }) => ({
      id: s.transactionId,
      data: { categoryId: o.categoryId },
    }),
    status: 404,
  },
  {
    route: 'POST /transactions/update',
    input: ({ owner: o, stranger: s }) => ({ id: s.transactionId, data: { tagIds: [o.tagId] } }),
    status: 400,
    body: { message: 'One or more tags were not found.' },
  },
  {
    route: 'POST /transactions/batch',
    input: ({ owner: o }) => ({ ids: [o.filedId], action: { action: 'exclude' } }),
    status: 400,
    body: { message: 'One or more transactions were not found.' },
  },
  {
    route: 'POST /transactions/batch',
    input: ({ owner: o }) => ({ ids: [o.filedId], action: { action: 'delete' } }),
    status: 400,
    body: { message: 'One or more transactions were not found.' },
  },
  {
    route: 'POST /transactions/batch',
    input: ({ owner: o, stranger: s }) => ({
      ids: [s.transactionId],
      action: { action: 'move', accountId: o.accountId },
    }),
    status: 400,
    body: { message: 'Account not found.' },
  },
  {
    route: 'POST /transactions/batch',
    input: ({ owner: o, stranger: s }) => ({
      ids: [s.transactionId],
      action: { action: 'category', categoryId: o.categoryId },
    }),
    status: 400,
    body: { message: 'Category not found.' },
  },
  {
    route: 'POST /transactions/batch',
    input: ({ owner: o, stranger: s }) => ({
      ids: [s.transactionId],
      action: { action: 'tags', tagIds: [o.tagId] },
    }),
    status: 400,
    body: { message: 'One or more tags were not found.' },
  },
  {
    route: 'POST /transactions/transfer/pair',
    input: ({ owner: o }) => ({ ids: [o.filedId, o.unfiledId] }),
    status: 400,
    body: { message: 'One or more transactions were not found.' },
  },
  {
    route: 'POST /transactions/transfer/pair',
    input: ({ owner: o, stranger: s }) => ({ ids: [s.transactionId, o.unfiledId] }),
    status: 400,
    body: { message: 'One or more transactions were not found.' },
  },
  {
    route: 'POST /transactions/transfer/unlink',
    input: ({ owner: o }) => ({ id: o.transferOutId }),
    status: 400,
  },
  {
    route: 'POST /transactions/delete',
    input: ({ owner: o }) => ({ id: o.filedId }),
    status: 200,
    body: { success: false },
  },
  { route: 'GET /analyze/tag-breakdown', input: () => MONTH, status: 200, ownerSees: true },
  { route: 'GET /analyze/top-merchants', input: () => MONTH, status: 200, ownerSees: true },
  {
    route: 'GET /analyze/monthly-stats',
    input: () => ({ month: '2026-11' }),
    status: 200,
    ownerSees: true,
  },
  { route: 'GET /analyze/spending-time-series', input: () => MONTH, status: 200 },
  {
    route: 'GET /analyze/spending-time-series',
    input: ({ owner: o }) => ({ ...MONTH, account: o.accountId }),
    status: 200,
  },
  { route: 'GET /tags/list', status: 200, ownerSees: true },
  { route: 'GET /institutions/list', status: 200 },
  {
    route: 'POST /institutions/create',
    input: () => ({ name: 'Stranger Bank', id: 'f3590000-bank' }),
    status: 400,
  },
  { route: 'GET /ledger/reconcile', status: 200, ownerSees: true },
  {
    route: 'GET /ledger/accounts/:id',
    id: ({ owner: o }) => o.accountId,
    status: 404,
    ownerSees: true,
  },
  {
    route: 'POST /ledger/adjustment',
    input: ({ owner: o }) => ({ accountId: o.accountId, targetBalance: 1, force: true }),
    status: 400,
    body: { message: 'Account was not found for the current user.' },
  },
  { route: 'GET /ledger/transfers', status: 200, ownerSees: true },
  { route: 'GET /ledger/runway', status: 200, ownerSees: true },
  { route: 'GET /runway/settings', status: 200, ownerSees: true },
  { route: 'POST /runway/settings/currency', input: () => ({ currencyCode: 'GBP' }), status: 200 },
  {
    route: 'POST /runway/settings/budget',
    input: ({ owner: o }) => ({ categoryId: o.categoryId, currencyCode: 'GBP', amount: 1 }),
    status: 400,
    body: { message: 'Category not found.' },
  },
  {
    route: 'POST /runway/settings/budget/delete',
    input: ({ owner: o }) => ({ budgetId: o.budgetId }),
    status: 200,
  },
  {
    route: 'POST /runway/calculate',
    input: () => ({ balance: 100, monthlyExpenses: 10 }),
    status: 200,
  },
  { route: 'GET /runway/budget-breakdown', input: () => ({ monthlyIncome: 1000 }), status: 200 },
  {
    route: 'GET /runway/savings-goal',
    input: () => ({ currentSavings: 1, goalAmount: 10, monthlyContribution: 1 }),
    status: 200,
  },
  {
    route: 'GET /runway/loan-details',
    input: () => ({ principal: 100, annualRate: 5, months: 12 }),
    status: 200,
  },
  {
    route: 'POST /sync/',
    input: ({ owner: o }) => ({
      starling: [starlingFeed({ accountUid: o.providerAccountId })],
      windows: WINDOWS,
    }),
    status: 200,
    body: { added: 0, held: [{ holdoutReason: expect.stringContaining('no hominem account') }] },
  },
  { route: 'GET /rulings/queue', status: 200, ownerSees: true },
  { route: 'GET /rulings/current', status: 200, ownerSees: true },
  { route: 'POST /rulings/prepare', status: 200 },
  {
    route: 'POST /rulings/verdict',
    input: ({ owner: o }) => ({
      preparationId: o.preparationId,
      clusterId: o.clusterId,
      rowIds: [o.unfiledId],
      verdict: 'kill',
    }),
    status: 400,
    body: { message: 'Preparation not found. Prepare transactions again.' },
  },
  { route: 'POST /wealth/brief', input: () => ({ date: '2026-11-06' }), status: 200 },
  { route: 'POST /wealth/look', input: () => ({ as_of: '2026-11-06' }), status: 200 },
  { route: 'POST /wealth/close', input: () => ({ month: '2026-11' }), status: 200 },
  { route: 'POST /wealth/integrity', input: () => ({ date: '2026-11-06' }), status: 200 },
  { route: 'GET /affordability/context', status: 200 },
  {
    route: 'POST /affordability/check',
    input: () => ({ purchaseAmount: 5, monthlyIncomeOverride: 10, monthlyExpensesOverride: 5 }),
    status: 200,
  },
  { route: 'POST /export/all', status: 200, ownerSees: true },
  // Wipes the stranger's own ledger, so it runs last.
  { route: 'POST /data/delete-all', input: () => ({ confirm: true }), status: 200 },
];

function appFor(userId: string) {
  return createRpcTestApp(financeRoutes, { path: BASE, user: financeRpcUser(userId) });
}

async function call(
  userId: string,
  { route, id }: Case,
  input: Record<string, unknown>,
  ledgers: Ledgers,
) {
  const [method, template = ''] = route.split(' ');
  const path = `${BASE}${id ? template.replace(':id', id(ledgers)) : template.replace(/\/$/, '')}`;
  const app = appFor(userId);
  if (method === 'POST') return postJson(app, path, input);
  const query = new URLSearchParams(
    Object.entries(querySchema.parse(input)).flatMap(([key, value]) =>
      [value].flat().map((item): [string, string] => [key, String(item)]),
    ),
  );
  return app.request(`${path}?${query}`);
}

describe('finance RPC routes keep two users apart', () => {
  let ledgers: Awaited<ReturnType<typeof seedLedgers>>;
  let before: Awaited<ReturnType<typeof snapshot>>;

  beforeAll(async () => {
    ledgers = await seedLedgers(OWNER, STRANGER);
    before = await snapshot(OWNER);
  });

  afterAll(() => ledgers.cleanup());

  it('has a case for every finance route', () => {
    const registered = financeRoutes.routes
      .filter((route) => route.method !== 'ALL')
      .map((route) => `${route.method} ${route.path}`);
    const covered = cases.map(({ route }) => route.replace(/\/$/, ''));
    expect([...new Set(covered)].sort()).toEqual([...new Set(registered)].sort());
  });

  it('saves nothing when an edit names a tag the caller does not own', async () => {
    const { transactionId } = ledgers.stranger;
    const read = () =>
      db
        .selectFrom('app.financeTransactions')
        .selectAll()
        .where('id', '=', transactionId)
        .executeTakeFirstOrThrow();
    const unchanged = await read();

    const response = await postJson(appFor(STRANGER), `${BASE}/transactions/update`, {
      id: transactionId,
      data: { description: 'Half saved', tagIds: [ledgers.owner.tagId] },
    });

    expect(response.status).toBe(400);
    expect(await read()).toEqual(unchanged);
  });

  it.each(cases.map((entry, index) => ({ ...entry, index })))('$route #$index', async (entry) => {
    const input = entry.input?.(ledgers) ?? {};
    const response = await call(STRANGER, entry, input, ledgers);
    const text = await response.text();
    const sent = { input, id: entry.id?.(ledgers) };

    expect(response.status).toBe(entry.status);
    if (entry.body) expect(JSON.parse(text)).toMatchObject(entry.body);
    expect(leaks(text, sent, ownerIds(ledgers.owner))).toEqual([]);
    expect(await snapshot(OWNER)).toEqual(before);
    expect(await borrowedIds(STRANGER, ledgers.owner)).toEqual([]);
    if (entry.ownerSees) {
      const seen = await call(OWNER, entry, input, ledgers);
      expect(leaks(await seen.text(), sent, ownerIds(ledgers.owner))).not.toEqual([]);
    }
  });
});
