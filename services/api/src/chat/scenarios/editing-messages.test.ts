import { randomUUID } from 'node:crypto';

import { db } from '@hominem/db/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ChatApp } from '../../testkit/chat-app';

type Message = { id: string; content: string; role: string };

async function contents(app: ChatApp, chatId: string) {
  const messages: Message[] = await (await app.get(`/${chatId}/messages`)).json();
  return messages.map((message) => message.content);
}

describe('deleting and editing messages', () => {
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

  const conversation = [
    { role: 'user', content: 'Question one' },
    { role: 'assistant', content: 'Answer one' },
    { role: 'user', content: 'Question two' },
    { role: 'assistant', content: 'Answer two' },
  ] as const;

  it('deleting a user message removes it and everything after it', async () => {
    const { chat, messages } = await app.seedChat(conversation);
    const response = await app.send('DELETE', `/${chat.id}/messages/${messages[2]?.id}`);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.deletedMessageIds).toEqual([messages[2]?.id, messages[3]?.id]);
    expect(await contents(app, chat.id)).toEqual(['Question one', 'Answer one']);
  });

  it('lists deleted messages oldest first, even after an earlier one was rewritten', async () => {
    const { chat, messages } = await app.seedChat(conversation);
    // Postgres moves an updated row, so an unordered select would now return it last.
    await db
      .updateTable('app.chatMessages')
      .set({ content: 'Question two, rewritten' })
      .where('id', '=', messages[2]!.id)
      .execute();

    const response = await app.send('DELETE', `/${chat.id}/messages/${messages[2]?.id}`);

    expect((await response.json()).deletedMessageIds).toEqual([messages[2]?.id, messages[3]?.id]);
  });

  it('editing a user message rewrites it and drops the replies that followed', async () => {
    const { chat, messages } = await app.seedChat(conversation);
    const response = await app.send('PATCH', `/${chat.id}/messages/${messages[0]?.id}`, {
      content: 'Question one, edited',
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ id: messages[0]?.id, content: 'Question one, edited' });
    expect(body.deletedMessageIds).toEqual(
      expect.arrayContaining([messages[1]?.id, messages[2]?.id, messages[3]?.id]),
    );
    expect(await contents(app, chat.id)).toEqual(['Question one, edited']);
  });

  it("will not delete or edit another user's message", async () => {
    const { chat, messages } = await app.seedChat(conversation);
    const target = `/${chat.id}/messages/${messages[0]?.id}`;

    expect((await stranger.send('DELETE', target)).status).not.toBe(200);
    expect((await stranger.send('PATCH', target, { content: 'Hijacked' })).status).not.toBe(200);
    expect(await contents(app, chat.id)).toEqual(conversation.map((message) => message.content));
  });

  it('leaves the chat alone when the message does not exist', async () => {
    const { chat } = await app.seedChat(conversation);
    const response = await app.send('DELETE', `/${chat.id}/messages/${randomUUID()}`);
    expect(response.status).not.toBe(200);
    expect(await contents(app, chat.id)).toHaveLength(4);
  });
});
