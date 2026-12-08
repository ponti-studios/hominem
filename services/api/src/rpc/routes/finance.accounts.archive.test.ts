import { pool } from '@hominem/db/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FINANCE_ROUTE_USER_ID, financeTestApp } from '../../testkit/fixtures/finance-rpc';
import { accountsRoutes } from './finance.accounts';

const accountId = 'c7200001-0000-4000-8000-000000000001';
const app = financeTestApp('accounts', accountsRoutes);

beforeAll(async () => {
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING`,
    [FINANCE_ROUTE_USER_ID, 'Archive Test User', `${FINANCE_ROUTE_USER_ID}@test.dev`],
  );
  await pool.query('DELETE FROM app.finance_accounts WHERE id = $1', [accountId]);
  await pool.query(
    `INSERT INTO app.finance_accounts (id, user_id, name, account_type)
     VALUES ($1, $2, 'Archive me', 'checking')`,
    [accountId, FINANCE_ROUTE_USER_ID],
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM app.finance_accounts WHERE id = $1', [accountId]);
});

async function setArchived(archived: boolean) {
  const response = await app.request('/api/finance/accounts/update', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: accountId, archived }),
  });
  expect(response.status).toBe(200);
  const { rows } = await pool.query(
    'SELECT archived_at, lifecycle_status FROM app.finance_accounts WHERE id = $1',
    [accountId],
  );
  return { body: await response.json(), row: rows[0] };
}

describe('archiving a finance account', () => {
  it('archives and unarchives without touching the lifecycle status', async () => {
    const archived = await setArchived(true);
    expect(archived.body).toMatchObject({ archived: true });
    expect(archived.row.archived_at).not.toBeNull();
    expect(archived.row.lifecycle_status).toBe('open');

    const restored = await setArchived(false);
    expect(restored.body).toMatchObject({ archived: false });
    expect(restored.row.archived_at).toBeNull();
  });
});
