import { randomUUID } from 'node:crypto';

import { recordAIUsageEvent } from '@hominem/ai';
import type { GenerationEvent } from '@hominem/chat';
import { ChatRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ChatApp } from '../../testkit/chat-app';

function sequencesOf(events: readonly GenerationEvent[]): number[] {
  return events.flatMap((event) => (event.sequence === null ? [] : [event.sequence]));
}

describe('starting a chat and replaying it', () => {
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

  it('creates the chat and commits the first reply in one stream', async () => {
    const result = await app.stream('/start-stream', {
      title: 'First chat',
      message: 'Hello SCRIPT:SAY=Hi, nice to meet you.',
    });

    expect(result.response.status).toBe(200);
    expect(result.doneCount).toBe(1);
    expect(result.state.phase).toBe('committed');
    const chats = await (await app.get('')).json();
    expect(chats.items.map((chat: { title: string }) => chat.title)).toContain('First chat');
  });

  it('replays the finished run instead of creating a second chat when the generation id repeats', async () => {
    const generationId = randomUUID();
    const body = { generationId, title: 'Once only', message: 'Hello SCRIPT:SAY=Only once.' };
    await app.stream('/start-stream', body);
    const again = await app.stream('/start-stream', body);

    expect(again.state.phase).toBe('committed');
    const chats = await (await app.get('')).json();
    expect(
      chats.items.filter((chat: { title: string }) => chat.title === 'Once only'),
    ).toHaveLength(1);
  });

  it('does not charge the allowance again when a sent message is retried', async () => {
    await app.stream('/start-stream', { title: 'Retry', message: 'Hello SCRIPT:SAY=Sure.' });
    const chats = await (await app.get('')).json();
    const chat = chats.items.find((item: { title: string }) => item.title === 'Retry');
    const body = { generationId: randomUUID(), message: 'Again SCRIPT:SAY=Once.' };
    const used = async () =>
      (
        await db
          .selectFrom('app.billingUsageEvents')
          .select('id')
          .where('userId', '=', app.userId)
          .where('kind', '=', 'chat')
          .execute()
      ).length;

    await app.stream(`/${chat.id}/stream`, body);
    const afterFirst = await used();
    const again = await app.stream(`/${chat.id}/stream`, body);

    expect(again.state.phase).toBe('committed');
    expect(await used()).toBe(afterFirst);
  });

  it('refuses a new chat once the monthly limit is reached, but still replays a finished one', async () => {
    const spender = await ChatApp.create();
    const generationId = randomUUID();
    const body = { generationId, title: 'Before the limit', message: 'Hello SCRIPT:SAY=Sure.' };
    await spender.stream('/start-stream', body);
    await recordAIUsageEvent({
      eventId: randomUUID(),
      userId: spender.userId,
      feature: 'chat_stream',
      operation: 'chat_completion',
      usage: {
        provider: 'openrouter',
        model: 'test-model',
        promptTokens: 1_000_000_000,
        outputTokens: 0,
        totalTokens: 1_000_000_000,
        costUsd: 1_000,
        reportedTotalTokens: null,
        cachedPromptTokens: null,
        reasoningTokens: null,
      },
      durationMs: 1,
    });

    const refused = await spender.send('POST', '/start-stream', {
      generationId: randomUUID(),
      title: 'Over the limit',
      message: 'Hello again',
    });
    const retried = await spender.stream('/start-stream', body);

    expect(refused.status).toBe(403);
    expect(retried.state.phase).toBe('committed');
    const chats = await (await spender.get('')).json();
    expect(chats.items.map((chat: { title: string }) => chat.title)).toEqual(['Before the limit']);
    await spender.close();
  });

  it('streams a duplicate of an active send to its end without creating a second message', async () => {
    const { chat } = await app.seedChat();
    const generationId = randomUUID();
    const body = {
      generationId,
      message: 'Hello SCRIPT:SAY=One reply for both requests. SCRIPT:STREAM',
    };

    const first = app.send('POST', `/${chat.id}/stream`, body);
    // Wait until the first request has created the run, then retry the same send while it is active.
    let duplicate: Promise<Response> | undefined;
    for (let tries = 0; duplicate === undefined && tries < 100; tries += 1) {
      const lookup = await app.get(`/${chat.id}/generations/${generationId}`);
      if (lookup.status === 200) {
        duplicate = app.send('POST', `/${chat.id}/stream`, body);
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    if (!duplicate) throw new Error('The first send never created a generation run');

    const [firstResponse, duplicateResponse] = await Promise.all([first, duplicate]);
    const [original, retried] = await Promise.all([
      app.read(firstResponse, generationId),
      app.read(duplicateResponse, generationId),
    ]);

    expect(retried.durable.map((event) => event.sequence)).toEqual(
      original.durable.map((event) => event.sequence),
    );
    expect(retried.state.phase).toBe('committed');
    const messages = await ChatRepository.getMessages(db, chat.id, 30, 0);
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant']);
  });

  it('replays only the durable events after the cursor, in order, and ends the stream', async () => {
    const first = await app.stream('/start-stream', {
      title: 'Replay me',
      message: 'Hello SCRIPT:SAY=A reply to replay.',
    });
    const chatId = first.chatId;
    const sequences = sequencesOf(first.durable);
    const cursor = sequences[1] ?? 0;

    const replay = await app.read(
      await app.get(`/${chatId}/generations/${first.generationId}/stream?afterSequence=${cursor}`),
      first.generationId,
    );

    expect(replay.durable.map((event) => event.sequence)).toEqual(
      sequences.filter((sequence) => sequence > cursor),
    );
    expect(replay.live).toEqual([]);
    expect(replay.doneCount).toBe(1);
  });

  it('resumes from a Last-Event-ID header the way a reconnecting browser sends it', async () => {
    const first = await app.stream('/start-stream', {
      title: 'Reconnect',
      message: 'Hello SCRIPT:SAY=Reconnect me.',
    });
    const sequences = sequencesOf(first.durable);
    const cursor = sequences[0] ?? 0;

    const replay = await app.read(
      await app.request(`/${first.chatId}/generations/${first.generationId}/stream`, {
        headers: { 'Last-Event-ID': String(cursor) },
      }),
      first.generationId,
    );

    expect(replay.durable.map((event) => event.sequence)).toEqual(
      sequences.filter((sequence) => sequence > cursor),
    );
  });

  it('gives a replay opened mid-run every event exactly once, in order', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { chat } = await app.seedChat();
      const generationId = randomUUID();
      const live = app.send('POST', `/${chat.id}/stream`, {
        generationId,
        message: `Hello SCRIPT:SAY=Race number ${attempt}.`,
      });

      // Open the replay while the run is being written; the run may not exist for a moment yet.
      let replayResponse = await app.get(
        `/${chat.id}/generations/${generationId}/stream?afterSequence=0`,
      );
      for (let tries = 0; replayResponse.status === 404 && tries < 50; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        replayResponse = await app.get(
          `/${chat.id}/generations/${generationId}/stream?afterSequence=0`,
        );
      }
      const [original, replay] = await Promise.all([
        live.then((response) => app.read(response, generationId)),
        app.read(replayResponse, generationId),
      ]);

      const expected = original.durable.map((event) => event.sequence);
      expect(replay.durable.map((event) => event.sequence)).toEqual(expected);
      expect(new Set(expected).size).toBe(expected.length);
      expect(replay.state.phase).toBe('committed');
    }
  });

  it('rejects a malformed replay cursor', async () => {
    const run = await app.stream('/start-stream', {
      title: 'Cursor',
      message: 'Hello SCRIPT:SAY=Cursor test.',
    });
    const response = await app.get(
      `/${run.chatId}/generations/${run.generationId}/stream?afterSequence=1.5`,
    );
    expect(response.status).toBe(400);
  });

  it("does not replay another user's generation", async () => {
    const mine = await app.stream('/start-stream', {
      title: 'Private',
      message: 'Hello SCRIPT:SAY=Private reply.',
    });
    const response = await stranger.get(
      `/${mine.chatId}/generations/${mine.generationId}/stream?afterSequence=0`,
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
