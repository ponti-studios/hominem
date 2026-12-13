import { randomUUID } from 'node:crypto';

import { authDb, db } from '@hominem/db/core';
import { FileRepository } from '@hominem/db/files';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AppContext, RpcUser } from '../middleware/auth';
import { requestIdMiddleware } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { validationErrorMiddleware } from '../middleware/validation';
import { filesRoutes } from './files';

// Real routes, database, rate limiter and queue. Storage is the package's in-memory backend under
// NODE_ENV=test (see r2-storage.ts), so this covers everything around the bytes: reservation
// rules, ownership, listing, signed reads and deletion. Moving real bytes through MinIO needs the
// local object store set up to match the API's storage credentials, which a test cannot assume.

function rpcUser(id: string): RpcUser {
  return {
    id,
    email: `${id}@files-routes.test`,
    name: 'Files Routes Test User',
    image: null,
    emailVerified: true,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function appFor(userId: string) {
  const user = rpcUser(userId);
  return new Hono<AppContext>()
    .onError(apiErrorHandler)
    .use(requestIdMiddleware)
    .use(validationErrorMiddleware)
    .use('*', async (c, next) => {
      c.set('auth', { user, userId, credential: 'session', scopes: [] });
      await next();
    })
    .route('/api/files', filesRoutes);
}

describe('files', () => {
  const aliceId = randomUUID();
  const bobId = randomUUID();
  const alice = appFor(aliceId);
  const bob = appFor(bobId);

  beforeAll(async () => {
    for (const id of [aliceId, bobId]) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Files Routes', email: `${id}@files-routes.test` })
        .execute();
    }
  });
  afterAll(async () => {
    for (const id of [aliceId, bobId]) {
      await authDb.deleteFrom('user').where('id', '=', id).execute();
    }
  });

  const post = (app: Hono<AppContext>, path: string, body?: unknown) =>
    app.request(`/api/files${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const reserve = (app: Hono<AppContext>) =>
    post(app, '/uploads', { originalName: 'a.png', mimetype: 'image/png', size: 16 });

  async function readyFile(userId: string) {
    const id = randomUUID();
    await FileRepository.upsert(db, {
      id,
      userId,
      storageKey: `users/${userId}/chats/${id}`,
      originalName: 'pixel.png',
      mimetype: 'image/png',
      size: 16,
      url: `http://localhost:9000/files/users/${userId}/chats/${id}`,
    });
    return id;
  }

  describe('starting an upload', () => {
    it('reserves a row and hands back a presigned PUT for exactly that file', async () => {
      const response = await reserve(alice);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toMatchObject({ method: 'PUT', headers: { 'content-type': 'image/png' } });
      expect(typeof body.uploadUrl).toBe('string');
      expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('rejects unsupported types and oversized files', async () => {
      const svg = await post(alice, '/uploads', {
        originalName: 'a.svg',
        mimetype: 'image/svg+xml',
        size: 10,
      });
      const big = await post(alice, '/uploads', {
        originalName: 'a.png',
        mimetype: 'image/png',
        size: 50 * 1024 * 1024,
      });
      expect(svg.status).toBe(400);
      expect(big.status).toBe(400);
    });
  });

  describe('completing an upload', () => {
    it('refuses an upload whose bytes never arrived, and drops the reservation', async () => {
      const { id } = await (await reserve(alice)).json();
      expect((await post(alice, `/uploads/${id}/complete`)).status).toBe(400);
      expect((await post(alice, `/uploads/${id}/complete`)).status).toBe(404);
    });

    it('does not know an upload that was never reserved', async () => {
      expect((await post(alice, `/uploads/${randomUUID()}/complete`)).status).toBe(404);
    });

    it("will not let another user complete someone's reservation", async () => {
      const { id } = await (await reserve(alice)).json();
      expect((await post(bob, `/uploads/${id}/complete`)).status).toBe(404);
    });
  });

  describe('a ready file', () => {
    it('hands the owner a signed url and lists the file', async () => {
      const id = await readyFile(aliceId);

      const url = await alice.request(`/api/files/${id}/url`);
      expect(url.status).toBe(200);
      expect(typeof (await url.json()).url).toBe('string');
      expect(JSON.stringify(await (await alice.request('/api/files')).json())).toContain(id);
    });

    it("keeps one user's files from another, for reading, listing and deleting", async () => {
      const id = await readyFile(aliceId);

      expect((await bob.request(`/api/files/${id}/url`)).status).toBe(404);
      expect(JSON.stringify(await (await bob.request('/api/files')).json())).not.toContain(id);
      const stolen = await bob.request(`/api/files/${id}`, { method: 'DELETE' });
      expect(stolen.status).toBeGreaterThanOrEqual(400);
      expect((await alice.request(`/api/files/${id}/url`)).status).toBe(200);
    });

    it('lets the owner delete it', async () => {
      const id = await readyFile(aliceId);
      expect((await alice.request(`/api/files/${id}`, { method: 'DELETE' })).status).toBe(200);
      expect((await alice.request(`/api/files/${id}/url`)).status).toBe(404);
    });
  });
});
