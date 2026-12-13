import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ChatApp } from '../../testkit/chat-app';

describe('reading chats', () => {
  let app: ChatApp;
  let stranger: ChatApp;
  beforeAll(async () => {
    app = await ChatApp.create();
    stranger = await ChatApp.other();
  });
  afterAll(async () => {
    await app.close();
    await stranger.close();
  });

  it('pages through the chat list with a cursor and no repeats', async () => {
    for (const title of ['One', 'Two', 'Three']) await app.seedChat([], title);

    const first = await (await app.get('?limit=2')).json();
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();

    const second = await (await app.get(`?limit=2&cursor=${first.nextCursor}`)).json();
    const ids = [...first.items, ...second.items].map((chat: { id: string }) => chat.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(3);
  });

  it('rejects a page size over the limit', async () => {
    expect((await app.get('?limit=101')).status).toBe(400);
  });

  it('returns an owned chat with its messages in order', async () => {
    const { chat } = await app.seedChat([
      { role: 'user', content: 'First question' },
      { role: 'assistant', content: 'First answer' },
    ]);
    const response = await app.get(`/${chat.id}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.messages.map((message: { content: string }) => message.content)).toEqual([
      'First question',
      'First answer',
    ]);
  });

  it('lists and searches the messages of an owned chat', async () => {
    const { chat } = await app.seedChat([
      { role: 'user', content: 'Tell me about pineapples' },
      { role: 'assistant', content: 'Pineapples are tropical fruit' },
      { role: 'user', content: 'And bananas?' },
    ]);

    const listed = await (await app.get(`/${chat.id}/messages`)).json();
    expect(listed).toHaveLength(3);

    const found = await (await app.get(`/${chat.id}/messages/search?query=pineapples`)).json();
    expect(found.length).toBeGreaterThan(0);
    expect(JSON.stringify(found)).toContain('pineapples');
    expect(JSON.stringify(found)).not.toContain('bananas');
  });

  it('rejects a search without a query', async () => {
    const { chat } = await app.seedChat();
    expect((await app.get(`/${chat.id}/messages/search`)).status).toBe(400);
  });

  it('lists the sources of an owned chat', async () => {
    const { chat } = await app.seedChat();
    const response = await app.get(`/${chat.id}/sources`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });

  it.each([
    ['the chat', (id: string) => `/${id}`],
    ['its messages', (id: string) => `/${id}/messages`],
    ['a message search', (id: string) => `/${id}/messages/search?query=anything`],
    ['its sources', (id: string) => `/${id}/sources`],
  ])('hides %s from a user who does not own the chat', async (_label, path) => {
    const { chat } = await app.seedChat([{ role: 'user', content: 'Mine' }]);
    expect((await stranger.get(path(chat.id))).status).toBe(404);
    expect((await app.get(path(randomUUID()))).status).toBe(404);
  });
});
