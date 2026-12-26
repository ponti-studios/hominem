import { randomUUID } from 'node:crypto';

import { pool } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const session = vi.hoisted(() => ({ userId: '' }));

vi.mock('../middleware/auth', () => ({
  authMiddleware: async (
    context: { set: (key: string, value: unknown) => void },
    next: () => Promise<void>,
  ) => {
    context.set('auth', { userId: session.userId });
    await next();
  },
}));

import type { AppContext } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { healthRoutes } from './health';

const app = new Hono<AppContext>().route('/health', healthRoutes).onError(apiErrorHandler);
const users: string[] = [];

async function signIn() {
  const id = randomUUID();
  users.push(id);
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Kitchen', $2, true)`,
    [id, `${id}@test.dev`],
  );
  session.userId = id;
}

beforeEach(signIn);

afterEach(async () => {
  await pool.query('DELETE FROM "user" WHERE id = ANY($1)', [users.splice(0)]);
});

async function call(method: string, path: string, body?: object, key?: string) {
  const response = await app.request(`/health/kitchen${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(key ? { 'idempotency-key': key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

const itemSchema = z.object({ id: z.number(), quantity: z.number() });

const flour = { name: 'Flour', unit: 'g', quantity: 500 };

async function addFlour() {
  const { body } = await call('POST', '/items', flour, randomUUID());
  return itemSchema.parse(body).id;
}

async function stockQuantity() {
  const { body } = await call('GET', '');
  return z.object({ stock: z.array(itemSchema) }).parse(body).stock[0]?.quantity;
}

function toast(item: number, amount: number) {
  return { name: 'Toast', ingredients: [{ item: String(item), amount }] };
}

describe('POST /kitchen/items', () => {
  it('adds an item once per key', async () => {
    const key = randomUUID();
    const first = await call('POST', '/items', flour, key);
    const retry = await call('POST', '/items', flour, key);

    expect(first).toMatchObject({ status: 201, body: flour });
    expect(retry).toEqual(first);
  });

  it('refuses a reused key, a duplicate name and a missing key', async () => {
    const key = randomUUID();
    await call('POST', '/items', flour, key);

    expect((await call('POST', '/items', { ...flour, quantity: 1 }, key)).status).toBe(409);
    expect((await call('POST', '/items', flour, randomUUID())).status).toBe(409);
    expect((await call('POST', '/items', flour)).status).toBe(400);
  });

  it('refuses part of a gram', async () => {
    const response = await call('POST', '/items', { ...flour, quantity: 1.5 }, randomUUID());

    expect(response.status).toBe(400);
  });
});

describe('PATCH /kitchen/items/:id', () => {
  it('recounts the item', async () => {
    const id = await addFlour();

    const response = await call('PATCH', `/items/${id}`, { quantity: 0 }, randomUUID());

    expect(response).toMatchObject({ status: 200, body: { id, quantity: 0 } });
  });

  it('does not undo a later restock when the recount is retried', async () => {
    const id = await addFlour();
    const key = randomUUID();
    await call('PATCH', `/items/${id}`, { quantity: 100 }, key);
    await call('POST', `/items/${id}/restocks`, { amount: 50 }, randomUUID());

    const retry = await call('PATCH', `/items/${id}`, { quantity: 100 }, key);

    expect(retry).toMatchObject({ status: 200, body: { quantity: 150 } });
  });

  it("does not find another person's item", async () => {
    const id = await addFlour();
    await signIn();

    const response = await call('PATCH', `/items/${id}`, { quantity: 1 }, randomUUID());

    expect(response.status).toBe(404);
  });
});

describe('POST /kitchen/items/:id/restocks', () => {
  it('adds stock once per key', async () => {
    const id = await addFlour();
    const key = randomUUID();

    await call('POST', `/items/${id}/restocks`, { amount: 250 }, key);
    const retry = await call('POST', `/items/${id}/restocks`, { amount: 250 }, key);

    expect(retry).toMatchObject({ status: 201, body: { quantity: 750 } });
  });

  it('refuses a total over a billion', async () => {
    const id = await addFlour();

    const response = await call(
      'POST',
      `/items/${id}/restocks`,
      { amount: 1_000_000_000 },
      randomUUID(),
    );

    expect(response.status).toBe(409);
  });

  it('refuses adding nothing', async () => {
    const id = await addFlour();

    const response = await call('POST', `/items/${id}/restocks`, { amount: 0 }, randomUUID());

    expect(response.status).toBe(400);
  });
});

describe('PUT /kitchen/meals/:id', () => {
  it('takes the ingredients from stock once', async () => {
    const item = await addFlour();
    const meal = randomUUID();

    await call('PUT', `/meals/${meal}`, toast(item, 125));
    const retry = await call('PUT', `/meals/${meal}`, toast(item, 125));

    expect(retry).toMatchObject({
      status: 200,
      body: { id: meal, label: 'Toast', ingredients: '125 g Flour', undone: false },
    });
    expect(await stockQuantity()).toBe(375);
  });

  it('takes nothing when there is not enough or an ingredient is missing', async () => {
    const item = await addFlour();

    expect((await call('PUT', `/meals/${randomUUID()}`, toast(item, 999))).status).toBe(409);
    expect((await call('PUT', `/meals/${randomUUID()}`, toast(999999, 1))).status).toBe(404);
    expect(await stockQuantity()).toBe(500);
  });
});

describe('DELETE /kitchen/meals/:id', () => {
  it('returns the ingredients to stock once', async () => {
    const item = await addFlour();
    const meal = randomUUID();
    await call('PUT', `/meals/${meal}`, toast(item, 125));

    await call('DELETE', `/meals/${meal}`);
    const retry = await call('DELETE', `/meals/${meal}`);

    expect(retry).toMatchObject({ status: 200, body: { id: meal, undone: true } });
    expect(await stockQuantity()).toBe(500);
  });

  it('does not find an unknown meal', async () => {
    expect((await call('DELETE', `/meals/${randomUUID()}`)).status).toBe(404);
  });
});
