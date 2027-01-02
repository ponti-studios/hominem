import { removeUsers, resetUsers, seedTransactions } from '@hominem/finance-services/test/factory';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { financeTestApp } from '../../testkit/fixtures/finance-rpc';
import { postJson } from '../../testkit/rpc-test-app';
import { accountsRoutes } from './finance.accounts';

const userId = 'b4020001-0000-4000-8000-000000000001';
const app = financeTestApp('accounts', accountsRoutes, userId);
const create = (body: object) => postJson(app, '/api/finance/accounts/create', body);
const remove = (id: string) => postJson(app, '/api/finance/accounts/delete', { id });

beforeAll(() => resetUsers(userId));
afterAll(() => removeUsers(userId));

describe('adding and deleting finance accounts', () => {
  it('creates an account once, and deletes it only while it is empty', async () => {
    const input = { accountType: 'savings', currencyCode: 'GBP', name: 'Rainy day' };
    const created = await create(input);
    expect(created.status).toBe(201);
    const { id } = z.object({ id: z.uuid() }).parse(await created.json());

    const again = await create({ ...input, name: 'rainy day' });
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ message: 'You already have "Rainy day".' });

    await seedTransactions(userId, [
      { accountId: id, amount: 10, description: 'Opening', postedOn: '2026-11-10' },
    ]);
    const refused = await remove(id);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      message: 'This account has transactions. Archive it instead.',
    });
  });

  it('deletes an empty account, and only your own', async () => {
    const created = await create({ accountType: 'cash', currencyCode: 'USD', name: 'Wallet' });
    const { id } = z.object({ id: z.uuid() }).parse(await created.json());
    const stranger = financeTestApp('accounts', accountsRoutes, crypto.randomUUID());
    expect((await postJson(stranger, '/api/finance/accounts/delete', { id })).status).toBe(404);
    expect((await remove(id)).status).toBe(200);
    expect((await remove(id)).status).toBe(404);
  });

  it('rejects an unknown type or currency', async () => {
    const input = { accountType: 'cash', currencyCode: 'USD', name: 'Jar' };
    expect((await create({ ...input, accountType: 'sofa' })).status).toBe(400);
    expect((await create({ ...input, currencyCode: 'QQQ' })).status).toBe(400);
  });
});
