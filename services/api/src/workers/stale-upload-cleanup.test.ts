import { pool } from '@hominem/db/core';
import { fileStorageService } from '@hominem/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { clearStaleUploads } from './stale-upload-cleanup';

const userId = 'c7100001-0000-4000-8000-000000000001';
const fileId = (n: number) => `c7100002-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING`,
    [userId, 'Stale Upload Test User', `${userId}@test.dev`],
  );
  await pool.query('DELETE FROM app.files WHERE owner_userid = $1', [userId]);
  await pool.query(
    `INSERT INTO app.files
       (id, owner_userid, storage_key, original_name, mimetype, size, url, status, createdat)
     VALUES
       ($1, $4, 'quarantine/stale', 'a.png', 'image/png', 1, '', 'pending', now() - interval '25 hours'),
       ($2, $4, 'quarantine/fresh', 'b.png', 'image/png', 1, '', 'pending', now() - interval '23 hours'),
       ($3, $4, 'users/done', 'c.png', 'image/png', 1, '', 'ready', now() - interval '30 days')`,
    [fileId(1), fileId(2), fileId(3), userId],
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM app.files WHERE owner_userid = $1', [userId]);
  await pool.query('DELETE FROM "user" WHERE id = $1', [userId]);
});

describe('clearStaleUploads', () => {
  it('removes day-old pending uploads and their objects, and nothing else', async () => {
    if (!('files' in fileStorageService) || !(fileStorageService.files instanceof Map)) {
      throw new Error('expected in-memory storage in tests');
    }
    const objects = fileStorageService.files;
    for (const key of ['quarantine/stale', 'quarantine/fresh', 'users/done']) {
      objects.set(key, Buffer.from('x'));
    }

    await clearStaleUploads();

    const { rows } = await pool.query(
      'SELECT id FROM app.files WHERE owner_userid = $1 ORDER BY id',
      [userId],
    );
    expect(rows.map((row) => row.id)).toEqual([fileId(2), fileId(3)]);
    expect(objects.has('quarantine/stale')).toBe(false);
    expect(objects.has('quarantine/fresh')).toBe(true);
    expect(objects.has('users/done')).toBe(true);
  });
});
