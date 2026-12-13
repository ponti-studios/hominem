import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';

import { authDb } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AppContext, RpcUser } from '../middleware/auth';
import { requestIdMiddleware } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { validationErrorMiddleware } from '../middleware/validation';

// The upload path through the real S3 code (R2StorageService) against the local MinIO: reserve a
// row, PUT actual bytes to the presigned URL, let the API verify and promote them, read them back
// through a freshly signed URL. Production is Cloudflare R2, which speaks the same S3 API.
// The in-memory store the rest of the suite uses runs none of this.

// A 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function rpcUser(id: string): RpcUser {
  return {
    id,
    email: `${id}@files-storage.test`,
    name: 'Files Storage Test User',
    image: null,
    emailVerified: true,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

// The local MinIO is part of the dev stack, not of CI. Without one this file has nothing to talk to,
// so it skips instead of failing the suite.
const minioUp = await new Promise<boolean>((resolve) => {
  const socket = createConnection({ host: 'localhost', port: 9000 });
  socket.setTimeout(1_000);
  socket.once('connect', () => {
    socket.destroy();
    resolve(true);
  });
  for (const event of ['error', 'timeout']) {
    socket.once(event, () => {
      socket.destroy();
      resolve(false);
    });
  }
});

describe.skipIf(!minioUp)('uploading through the real object store', () => {
  const aliceId = randomUUID();
  const bobId = randomUUID();
  let alice: Hono<AppContext>;
  let bob: Hono<AppContext>;
  const stored: string[] = [];
  const envBefore = { ...process.env };

  function appFor(userId: string, routes: Hono<AppContext>) {
    const user = rpcUser(userId);
    return new Hono<AppContext>()
      .onError(apiErrorHandler)
      .use(requestIdMiddleware)
      .use(validationErrorMiddleware)
      .use('*', async (c, next) => {
        c.set('auth', { user, userId, credential: 'session', scopes: [] });
        await next();
      })
      .route('/api/files', routes);
  }

  beforeAll(async () => {
    // The local MinIO's documented defaults, set here so the test does not depend on anyone's .env.
    process.env.STORAGE_BACKEND = 'real';
    process.env.R2_ENDPOINT = 'http://localhost:9000';
    process.env.R2_BUCKET_NAME = 'storage';
    process.env.R2_ACCESS_KEY_ID = 'minioadmin';
    process.env.R2_SECRET_ACCESS_KEY = 'minioadmin';
    process.env.R2_PUBLIC_URL = 'http://localhost:9000';
    const { filesRoutes } = await import('./files');
    alice = appFor(aliceId, filesRoutes);
    bob = appFor(bobId, filesRoutes);
    for (const id of [aliceId, bobId]) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Files Storage', email: `${id}@files-storage.test` })
        .execute();
    }
  });
  afterAll(async () => {
    // Remove what this file put in the bucket, then the users, then restore the environment.
    for (const id of stored) await alice.request(`/api/files/${id}`, { method: 'DELETE' });
    for (const key of [
      'STORAGE_BACKEND',
      'R2_ENDPOINT',
      'R2_BUCKET_NAME',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_PUBLIC_URL',
    ]) {
      if (envBefore[key] === undefined) delete process.env[key];
      else process.env[key] = envBefore[key];
    }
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

  async function upload(bytes: Buffer, app = alice) {
    const reserved = await post(app, '/uploads', {
      originalName: 'pixel.png',
      mimetype: 'image/png',
      size: bytes.length,
    });
    expect(reserved.status).toBe(200);
    const intent = await reserved.json();
    const put = await fetch(intent.uploadUrl, {
      method: 'PUT',
      headers: intent.headers,
      body: new Uint8Array(bytes),
    });
    expect(put.ok).toBe(true);
    stored.push(intent.id);
    return intent.id;
  }

  it('takes a file from reservation to a signed URL that serves the same bytes', async () => {
    const id = await upload(PNG);

    const completed = await post(alice, `/uploads/${id}/complete`);
    expect(completed.status).toBe(200);

    const { url } = await (await alice.request(`/api/files/${id}/url`)).json();
    const served = await fetch(url);
    expect(served.status).toBe(200);
    expect(Buffer.from(await served.arrayBuffer()).equals(PNG)).toBe(true);
  });

  it('refuses bytes that are not the image they claim to be, and drops the reservation', async () => {
    const id = await upload(Buffer.from('this is plainly not a png at all!!'));
    expect((await post(alice, `/uploads/${id}/complete`)).status).toBe(400);
    expect((await post(alice, `/uploads/${id}/complete`)).status).toBe(404);
  });

  it('refuses an upload whose bytes never arrived', async () => {
    const reserved = await post(alice, '/uploads', {
      originalName: 'pixel.png',
      mimetype: 'image/png',
      size: PNG.length,
    });
    const { id } = await reserved.json();
    expect((await post(alice, `/uploads/${id}/complete`)).status).toBe(400);
  });

  it("will not let another user complete or read someone's upload", async () => {
    const id = await upload(PNG);
    expect((await post(bob, `/uploads/${id}/complete`)).status).toBe(404);
    await post(alice, `/uploads/${id}/complete`);
    expect((await bob.request(`/api/files/${id}/url`)).status).toBe(404);
  });
});
