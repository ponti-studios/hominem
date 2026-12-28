import { randomUUID } from 'node:crypto';

import { ChatRepository } from '@hominem/db/chats';
import { db, pool } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import { chatsRoutes } from './chats';

const app = new Hono<AppContext>().route('/chats', chatsRoutes).onError(apiErrorHandler);
const chatSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

async function signIn() {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Chats', $2, true)`,
    [id, `${id}@test.dev`],
  );
  session.userId = id;
}

afterEach(async () => {
  await pool.query('DELETE FROM app.chats WHERE owner_userid = $1', [session.userId]);
  await pool.query('DELETE FROM app.notes WHERE owner_userid = $1', [session.userId]);
  await pool.query('DELETE FROM "user" WHERE id = $1', [session.userId]);
});

async function request(method: string, path: string, body?: object) {
  const response = await app.request(`/chats${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

async function createChat(title = 'Test chat') {
  const response = await request('POST', '', { title });
  expect(response.status).toBe(201);
  return chatSchema.parse(response.body);
}

describe('chat routes', () => {
  it('creates, lists, updates, and archives a chat', async () => {
    await signIn();
    const chat = await createChat('Initial title');

    expect(chat).toMatchObject({ title: 'Initial title', archivedAt: null });
    expect((await request('GET', '')).body.items).toEqual([chat]);

    expect(await request('PATCH', `/${chat.id}`, { title: 'Updated title' })).toEqual({
      status: 200,
      body: { success: true },
    });
    expect((await request('GET', `/${chat.id}`)).body).toMatchObject({ title: 'Updated title' });

    const archived = await request('POST', `/${chat.id}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.archivedAt).toEqual(expect.any(String));
    expect((await request('GET', '')).body.items).toEqual([]);
    expect(
      (await request('GET', '?includeArchived=true')).body.items.map(
        (entry: { id: string }) => entry.id,
      ),
    ).toEqual([chat.id]);
  });

  it('lists, searches, edits, and deletes messages', async () => {
    await signIn();
    const chat = await createChat();
    const first = await ChatRepository.insertMessage(db, {
      chatId: chat.id,
      authorUserId: session.userId,
      role: 'user',
      content: 'Hello alpha',
    });
    await ChatRepository.insertMessage(db, {
      chatId: chat.id,
      authorUserId: session.userId,
      role: 'assistant',
      content: 'Reply beta',
    });

    const messages = await request('GET', `/${chat.id}/messages`);
    expect(messages.status).toBe(200);
    expect(messages.body).toHaveLength(2);

    const search = await request('GET', `/${chat.id}/messages/search?query=alpha`);
    expect(search.status).toBe(200);
    expect(search.body.map((message: { id: string }) => message.id)).toEqual([first.id]);

    const edited = await request('PATCH', `/${chat.id}/messages/${first.id}`, {
      content: 'Hello gamma',
    });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      id: first.id,
      content: 'Hello gamma',
      deletedMessageIds: expect.any(Array),
    });

    const second = await ChatRepository.insertMessage(db, {
      chatId: chat.id,
      authorUserId: session.userId,
      role: 'user',
      content: 'To delete',
    });
    const deleted = await request('DELETE', `/${chat.id}/messages/${second.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deletedMessageIds: [second.id] });
  });

  it('adds, lists, and removes chat sources', async () => {
    await signIn();
    const chat = await createChat();
    const noteId = randomUUID();
    await pool.query(
      `INSERT INTO app.notes (id, owner_userid, title, content, createdat, updatedat)
       VALUES ($1, $2, 'Source note', 'Hello', now(), now())`,
      [noteId, session.userId],
    );

    const added = await request('POST', `/${chat.id}/sources`, { noteId });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ chatId: chat.id, noteId, title: 'Source note' });

    const listed = await request('GET', `/${chat.id}/sources`);
    expect(listed.body.map((source: { noteId: string }) => source.noteId)).toEqual([noteId]);

    expect(await request('DELETE', `/${chat.id}/sources/${noteId}`)).toEqual({
      status: 200,
      body: { removed: true },
    });
    expect((await request('GET', `/${chat.id}/sources`)).body).toEqual([]);
  });
});
