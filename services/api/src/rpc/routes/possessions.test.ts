import { randomUUID } from 'node:crypto';

import { authDb, db } from '@hominem/db/core';
import { FileRepository } from '@hominem/db/files';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AppContext, RpcUser } from '../middleware/auth';
import { requestIdMiddleware } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { validationErrorMiddleware } from '../middleware/validation';
import { possessionsRoutes } from './possessions';

// Real routes, service and database. Only the signed-in user is set up by hand.

function rpcUser(id: string): RpcUser {
  return {
    id,
    email: `${id}@possessions-routes.test`,
    name: 'Possessions Routes Test User',
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function appFor(userId: string | null) {
  const app = new Hono<AppContext>()
    .onError(apiErrorHandler)
    .use(requestIdMiddleware)
    .use(validationErrorMiddleware);
  if (userId) {
    const user = rpcUser(userId);
    app.use('*', async (c, next) => {
      c.set('auth', { user, userId, credential: 'session', scopes: [] });
      await next();
    });
  }
  return app.route('/api/possessions', possessionsRoutes);
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

describe('possessions routes', () => {
  const aliceId = randomUUID();
  const bobId = randomUUID();
  const alice = appFor(aliceId);
  const bob = appFor(bobId);

  beforeAll(async () => {
    for (const id of [aliceId, bobId]) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Possessions Routes', email: `${id}@possessions-routes.test` })
        .execute();
    }
  });
  afterAll(async () => {
    for (const id of [aliceId, bobId]) {
      await authDb.deleteFrom('user').where('id', '=', id).execute();
    }
  });

  it('requires authentication', async () => {
    const response = await appFor(null).request(
      '/api/possessions/upsert',
      json('POST', { externalId: 'ITM-1', name: 'Lamp' }),
    );
    expect(response.status).toBe(401);
  });

  it('rejects an upsert with no external id, and stores nothing', async () => {
    const response = await alice.request(
      '/api/possessions/upsert',
      json('POST', { name: 'No key' }),
    );
    expect(response.status).toBe(400);
    const listed = await (await alice.request('/api/possessions')).json();
    expect(JSON.stringify(listed)).not.toContain('No key');
  });

  it('creates on the first upsert and updates the same item on the second', async () => {
    const first = await (
      await alice.request(
        '/api/possessions/upsert',
        json('POST', { externalId: 'ITM-1', name: 'Lamp' }),
      )
    ).json();
    const second = await (
      await alice.request(
        '/api/possessions/upsert',
        json('POST', { externalId: 'ITM-1', name: 'Brass lamp' }),
      )
    ).json();

    expect(first.created).toBe(true);
    expect(second).toEqual({ id: first.id, created: false });
    const listed = JSON.stringify(await (await alice.request('/api/possessions')).json());
    expect(listed).toContain('Brass lamp');
    expect(listed).not.toContain('"Lamp"');
  });

  it('keeps one user’s items out of another user’s account, even with the same external id', async () => {
    const mine = await (
      await alice.request(
        '/api/possessions/upsert',
        json('POST', { externalId: 'SHARED', name: 'Alice' }),
      )
    ).json();
    const theirs = await (
      await bob.request(
        '/api/possessions/upsert',
        json('POST', { externalId: 'SHARED', name: 'Bob' }),
      )
    ).json();

    expect(theirs.created).toBe(true);
    expect(theirs.id).not.toBe(mine.id);
    expect(JSON.stringify(await (await bob.request('/api/possessions')).json())).not.toContain(
      'Alice',
    );
  });

  it('bulk-upserts a batch and reports each item', async () => {
    const response = await alice.request(
      '/api/possessions/bulk-upsert',
      json('POST', {
        items: [
          { externalId: 'BULK-1', name: 'One' },
          { externalId: 'BULK-2', name: 'Two' },
        ],
      }),
    );
    expect(response.status).toBe(200);
    const { results } = await response.json();
    expect(results.map((item: { externalId: string }) => item.externalId)).toEqual([
      'BULK-1',
      'BULK-2',
    ]);
    expect(results.every((item: { created: boolean }) => item.created)).toBe(true);
  });

  it('rejects a bulk batch over 100 items and stores none of it', async () => {
    const response = await alice.request(
      '/api/possessions/bulk-upsert',
      json('POST', {
        items: Array.from({ length: 101 }, (_, i) => ({ externalId: `OVER-${i}`, name: 'x' })),
      }),
    );
    expect(response.status).toBe(400);
    expect(JSON.stringify(await (await alice.request('/api/possessions')).json())).not.toContain(
      'OVER-0',
    );
  });

  it('upserts a container by external id', async () => {
    const first = await (
      await alice.request(
        '/api/possessions/containers/upsert',
        json('POST', { externalId: 'CON-1', name: 'Crate' }),
      )
    ).json();
    const again = await (
      await alice.request(
        '/api/possessions/containers/upsert',
        json('POST', { externalId: 'CON-1', name: 'Big crate' }),
      )
    ).json();
    expect(first.created).toBe(true);
    expect(again).toEqual({ id: first.id, created: false });
  });

  it('serves an item’s history, the weight report and validation', async () => {
    const { id } = await (
      await alice.request(
        '/api/possessions/upsert',
        json('POST', { externalId: 'HIST-1', name: 'Chair' }),
      )
    ).json();

    const history = await (await alice.request(`/api/possessions/${id}/history`)).json();
    expect(Array.isArray(history.events)).toBe(true);
    expect(await (await alice.request('/api/possessions/weight-report')).json()).toHaveProperty(
      'report',
    );
    const validation = await alice.request('/api/possessions/validate');
    expect(validation.status).toBe(200);
    expect(await validation.json()).toHaveProperty('findings');
  });

  describe('photos', () => {
    async function newItemAndFile() {
      const { id } = await (
        await alice.request(
          '/api/possessions/upsert',
          json('POST', { externalId: `PHOTO-${randomUUID()}`, name: 'Photographed' }),
        )
      ).json();
      const fileId = randomUUID();
      await FileRepository.upsert(db, {
        id: fileId,
        userId: aliceId,
        storageKey: `test/${fileId}.jpg`,
        originalName: 'front.jpg',
        mimetype: 'image/jpeg',
        size: 10,
        url: `http://localhost:9000/test/${fileId}.jpg`,
      });
      return { id, fileId };
    }

    it('requires authentication', async () => {
      const response = await appFor(null).request(`/api/possessions/${randomUUID()}/images`);
      expect(response.status).toBe(401);
    });

    it('attaches, lists, reorders and removes a photo', async () => {
      const { id, fileId } = await newItemAndFile();

      const attached = await alice.request(
        `/api/possessions/${id}/images`,
        json('POST', { fileId, altText: '  front  ' }),
      );
      expect(attached.status).toBe(201);
      const { image } = await attached.json();
      expect(image.fileId).toBe(fileId);

      const listed = await (await alice.request(`/api/possessions/${id}/images`)).json();
      expect(listed.images).toHaveLength(1);
      expect(listed.images[0].altText).toBe('front');

      const reordered = await alice.request(
        `/api/possessions/${id}/images/order`,
        json('PUT', { imageIds: [image.id] }),
      );
      expect(reordered.status).toBe(200);

      const removed = await alice.request(
        `/api/possessions/${id}/images/${image.id}`,
        json('DELETE'),
      );
      expect(await removed.json()).toEqual({ removed: true });
      expect((await (await alice.request(`/api/possessions/${id}/images`)).json()).images).toEqual(
        [],
      );
    });

    it('rejects a malformed file id', async () => {
      const { id } = await newItemAndFile();
      const response = await alice.request(
        `/api/possessions/${id}/images`,
        json('POST', { fileId: 'nope' }),
      );
      expect(response.status).toBe(400);
    });

    it('will not attach a file the user does not own', async () => {
      const { id } = await newItemAndFile();
      const bobsFile = randomUUID();
      await FileRepository.upsert(db, {
        id: bobsFile,
        userId: bobId,
        storageKey: `test/${bobsFile}.jpg`,
        originalName: 'bob.jpg',
        mimetype: 'image/jpeg',
        size: 10,
        url: `http://localhost:9000/test/${bobsFile}.jpg`,
      });
      const response = await alice.request(
        `/api/possessions/${id}/images`,
        json('POST', { fileId: bobsFile }),
      );
      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });
});
