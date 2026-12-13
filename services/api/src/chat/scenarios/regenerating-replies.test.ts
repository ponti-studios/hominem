import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ChatApp } from '../../testkit/chat-app';
import {
  clearRecordedProviderRequests,
  recordedProviderRequests,
} from '../../testkit/scripted-providers';

type Message = { id: string; content: string; role: string };

async function messagesOf(app: ChatApp, chatId: string): Promise<Message[]> {
  return (await app.get(`/${chatId}/messages`)).json();
}

describe('regenerating a reply', () => {
  let app: ChatApp;
  beforeAll(async () => {
    app = await ChatApp.create();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(clearRecordedProviderRequests);

  it('replaces the old reply with a fresh one, built from the turn that came before it', async () => {
    const { chat, messages } = await app.seedChat([
      { role: 'user', content: 'Earlier question' },
      { role: 'assistant', content: 'Earlier answer' },
      { role: 'user', content: 'Hello SCRIPT:SAY=A better reply.' },
      { role: 'assistant', content: 'The reply to replace' },
    ]);

    const result = await app.stream(`/${chat.id}/messages/${messages[3]?.id}/regenerate`, {});

    expect(result.state.phase).toBe('committed');
    expect((await messagesOf(app, chat.id)).map((message) => message.content)).toEqual([
      'Earlier question',
      'Earlier answer',
      'Hello SCRIPT:SAY=A better reply.',
      'A better reply.',
    ]);
    const sent = z
      .array(z.object({ role: z.string(), content: z.unknown() }))
      .parse(recordedProviderRequests().at(-1)?.messages ?? []);
    expect(sent.slice(1).map((message) => message.content)).toEqual([
      'Earlier question',
      'Earlier answer',
      'Hello SCRIPT:SAY=A better reply.',
    ]);
  });

  it('writes a first reply for an edited user message that has none', async () => {
    const { chat, messages } = await app.seedChat([
      { role: 'user', content: 'Edited SCRIPT:SAY=Fresh answer.' },
    ]);

    const result = await app.stream(`/${chat.id}/messages/${messages[0]?.id}/regenerate`, {});

    expect(result.state.phase).toBe('committed');
    expect((await messagesOf(app, chat.id)).map((message) => message.content)).toEqual([
      'Edited SCRIPT:SAY=Fresh answer.',
      'Fresh answer.',
    ]);
  });

  it('refuses a user message that already has a reply', async () => {
    const { chat, messages } = await app.seedChat([
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: 'Answer' },
    ]);
    const response = await app.send('POST', `/${chat.id}/messages/${messages[0]?.id}/regenerate`, {
      generationId: randomUUID(),
    });
    expect(response.status).toBe(400);
    expect(recordedProviderRequests()).toHaveLength(0);
  });

  it('refuses a message that does not exist', async () => {
    const { chat } = await app.seedChat([{ role: 'user', content: 'Question' }]);
    const response = await app.send('POST', `/${chat.id}/messages/${randomUUID()}/regenerate`, {
      generationId: randomUUID(),
    });
    expect(response.status).toBe(400);
    expect(recordedProviderRequests()).toHaveLength(0);
  });

  it('refuses an assistant message that has no user turn before it', async () => {
    const { chat, messages } = await app.seedChat([
      { role: 'assistant', content: 'Out of nowhere' },
    ]);
    const response = await app.send('POST', `/${chat.id}/messages/${messages[0]?.id}/regenerate`, {
      generationId: randomUUID(),
    });
    expect(response.status).toBe(400);
    expect(recordedProviderRequests()).toHaveLength(0);
  });
});
