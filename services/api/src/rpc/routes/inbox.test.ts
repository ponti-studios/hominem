import { pool } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { requestIdMiddleware, type AppContext, type RpcUser } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { validationErrorMiddleware } from '../middleware/validation';
import { inboxRoutes } from './inbox';

const userId = 'b6000001-0000-4000-8000-000000000001';
const otherId = 'b6000001-0000-4000-8000-000000000002';
const owners = [userId, otherId];
const rowId = (n: number) => `b6000002-0000-4000-8000-${String(n).padStart(12, '0')}`;

const user: RpcUser = {
  id: userId,
  email: `${userId}@test.dev`,
  name: 'Inbox Test User',
  emailVerified: true,
  image: null,
  isAdmin: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const app = new Hono<AppContext>()
  .onError(apiErrorHandler)
  .use(requestIdMiddleware)
  .use(validationErrorMiddleware)
  .use('*', async (c, next) => {
    c.set('auth', { user, userId, credential: 'session', scopes: [] });
    await next();
  })
  .route('/inbox', inboxRoutes);

interface Page {
  items: { kind: string; id: string; entityId: string; preview: string | null }[];
  nextCursor: string | null;
}

async function readPage(limit: number, cursor?: string): Promise<Page> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  const res = await app.request(`/inbox?${params.toString()}`);
  expect(res.status).toBe(200);
  const page: Page = await res.json();
  return page;
}

const at = (day: number) => `2026-03-${String(day).padStart(2, '0')} 10:00:00+00`;

async function addChat(n: number, owner: string, day: number, archived = false) {
  await pool.query(
    `INSERT INTO app.chats (id, owner_userid, title, createdat, last_message_at, archived_at)
     VALUES ($1, $2, 'chat', $3, $3, $4)`,
    [rowId(n), owner, at(day), archived ? at(day) : null],
  );
}

async function addNote(n: number, owner: string, day: number, content: string) {
  await pool.query(
    `INSERT INTO app.notes (id, owner_userid, title, content, createdat, updatedat)
     VALUES ($1, $2, 'note', $3, $4, $4)`,
    [rowId(n), owner, content, at(day)],
  );
}

async function clear() {
  await pool.query('DELETE FROM app.chats WHERE owner_userid = ANY($1)', [owners]);
  await pool.query('DELETE FROM app.notes WHERE owner_userid = ANY($1)', [owners]);
}

beforeAll(async () => {
  for (const id of owners) {
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Inbox Test User', $2, true)
       ON CONFLICT (id) DO NOTHING`,
      [id, `${id}@test.dev`],
    );
  }
  await clear();
  await addChat(1, userId, 9);
  await addNote(2, userId, 8, 'x'.repeat(500));
  await addNote(3, userId, 7, 'short');
  await addChat(4, userId, 6);
  // Same timestamp: the higher id comes first.
  await addChat(5, userId, 5);
  await addNote(6, userId, 5, 'tied');
  await addChat(7, userId, 4, true);
  await addNote(8, otherId, 10, 'not yours');
});

afterAll(async () => {
  await clear();
  await pool.query('DELETE FROM "user" WHERE id = ANY($1)', [owners]);
});

const expected = [1, 2, 3, 4, 6, 5].map(rowId);

describe('GET /inbox', () => {
  it('mixes chats and notes newest first, without archived or other people’s rows', async () => {
    const page = await readPage(50);

    expect(page.items.map((item) => item.id)).toEqual(expected);
    expect(page.nextCursor).toBeNull();
  });

  it('previews notes only, cut to 240 characters', async () => {
    const { items } = await readPage(50);

    expect(items[0]).toMatchObject({ kind: 'chat', preview: null, entityId: rowId(1) });
    expect(items[1]).toMatchObject({ kind: 'note', preview: 'x'.repeat(240) });
  });

  it.each([1, 2, 4])('walks in pages of %i with no repeats or gaps', async (limit) => {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await readPage(limit, cursor);
      ids.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor && ids.length <= expected.length);

    expect(ids).toEqual(expected);
  });
});
