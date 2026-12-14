import { pool } from '@hominem/db/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FINANCE_ROUTE_USER_ID, financeTestApp } from '../../testkit/fixtures/finance-rpc';
import { categoriesRoutes } from './finance.categories';

const accountId = 'c7300001-0000-4000-8000-000000000001';
const first = 'c7300002-0000-4000-8000-000000000001';
const duplicate = 'c7300002-0000-4000-8000-000000000002';
const other = 'c7300002-0000-4000-8000-000000000003';
const app = financeTestApp('categories', categoriesRoutes);

async function clear() {
  await pool.query('DELETE FROM app.finance_transactions WHERE user_id = $1', [
    FINANCE_ROUTE_USER_ID,
  ]);
  await pool.query(`DELETE FROM app.finance_categories WHERE user_id = $1`, [
    FINANCE_ROUTE_USER_ID,
  ]);
}

beforeAll(async () => {
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING`,
    [FINANCE_ROUTE_USER_ID, 'Category Test User', `${FINANCE_ROUTE_USER_ID}@test.dev`],
  );
  await pool.query(
    `INSERT INTO app.finance_accounts (id, user_id, name, account_type)
     VALUES ($1, $2, 'Categories', 'checking') ON CONFLICT (id) DO NOTHING`,
    [accountId, FINANCE_ROUTE_USER_ID],
  );
});

beforeEach(async () => {
  await clear();
  await pool.query(
    `INSERT INTO app.finance_categories (id, user_id, name)
     VALUES ($1, $4, 'Groceries'), ($2, $4, 'Groceries'), ($3, $4, 'Dining')`,
    [first, duplicate, other, FINANCE_ROUTE_USER_ID],
  );
  await pool.query(
    `INSERT INTO app.finance_transactions
       (user_id, account_id, amount, transaction_type, posted_on, currency_code, category_id)
     VALUES ($1, $2, -10, 'debit', '2026-12-01', 'USD', $3)`,
    [FINANCE_ROUTE_USER_ID, accountId, duplicate],
  );
});

afterAll(async () => {
  await clear();
  await pool.query('DELETE FROM app.finance_accounts WHERE id = $1', [accountId]);
});

async function post(path: string, body: object) {
  const response = await app.request(`/api/finance/categories/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.status;
}

const categoriesBody = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string(), transactionCount: z.number() })),
});

async function list() {
  const response = await app.request('/api/finance/categories/list');
  const body = categoriesBody.parse(await response.json());
  return body.categories.map((category) => [category.name, category.transactionCount]);
}

describe('managing finance categories', () => {
  it('merges two categories that share a name', async () => {
    expect(await post('merge', { fromIds: [duplicate], intoId: first })).toBe(200);
    expect(await list()).toEqual([
      ['Dining', 0],
      ['Groceries', 1],
    ]);
  });

  it('merges several categories in one call', async () => {
    expect(await post('merge', { fromIds: [duplicate, other], intoId: first })).toBe(200);
    expect(await list()).toEqual([['Groceries', 1]]);
  });

  it('refuses to rename onto a name in use, and renames to a free one', async () => {
    expect(await post('rename', { id: other, name: ' groceries ' })).toBe(400);
    expect(await post('rename', { id: other, name: 'Eating out' })).toBe(200);
    expect(await list()).toContainEqual(['Eating out', 0]);
  });

  it('deletes only unused categories', async () => {
    expect(await post('delete', { id: duplicate })).toBe(400);
    expect(await post('delete', { id: other })).toBe(200);
    expect(await list()).toHaveLength(2);
  });

  it('refuses to create a second category with the same name', async () => {
    expect(await post('create', { name: 'dining' })).toBe(400);
    expect(await post('create', { name: 'Pets' })).toBe(200);
  });
});
