import { randomUUID } from 'node:crypto';

import { parseGenerationWireEvent, type GenerationEvent } from '@hominem/chat';
import {
  createGenerationClientState,
  reduceGenerationClientEvent,
  type GenerationClientState,
} from '@hominem/chat/client';
import { ChatRepository } from '@hominem/db/chats';
import { authDb, db } from '@hominem/db/core';
import { Hono } from 'hono';

import type { AppContext, RpcUser } from '../rpc/middleware/auth';
import { requestIdMiddleware } from '../rpc/middleware/auth';
import { apiErrorHandler } from '../rpc/middleware/error';
import { validationErrorMiddleware } from '../rpc/middleware/validation';
import { chatsRoutes } from '../rpc/routes/chats';
import {
  acquireGenerationEventListener,
  releaseGenerationEventListener,
} from './generation-events-listener';
import { readGenerationEvents } from './sse-reader';

// The real chat API, for scenario tests: the production routes, services, repositories, database,
// storage and queues. The only thing that is not real is the far end of the network (OpenRouter and
// email), which the scripted dispatcher answers (see scripted-providers.ts, installed for every
// test file by setup.ts). Nothing in here mocks a module, so a scenario fails when two real parts
// disagree, which is the failure a mock hides.

export type SseResult = {
  response: Response;
  events: GenerationEvent[];
  durable: GenerationEvent[];
  live: GenerationEvent[];
  doneCount: number;
  chatId: string | null;
  state: GenerationClientState;
};

export type SpeechClip = { index: number; final: boolean; text: string };

function rpcUser(id: string): RpcUser {
  return {
    id,
    email: `${id}@chat-app.test`,
    name: 'Chat App Test User',
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

/** Split an SSE body into generation events the way the app's client does. */
function parseSseBody(body: string, generationId: string): Omit<SseResult, 'response'> {
  const lines = body.split('\n');
  const doneCount = lines.filter((line) => line === 'data: [DONE]').length;
  const events = lines
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => parseGenerationWireEvent(JSON.parse(line.slice('data: '.length))));
  let state = createGenerationClientState(generationId);
  for (const event of events) state = reduceGenerationClientEvent(state, event);
  const accepted = events.find((event) => event.payload.type === 'generation.accepted');
  return {
    events,
    chatId:
      accepted?.payload.type === 'generation.accepted' && accepted.payload.chat
        ? accepted.payload.chat.id
        : null,
    durable: events.filter((event) => event.sequence !== null),
    live: events.filter((event) => event.sequence === null),
    doneCount,
    state,
  };
}

/**
 * The scripted speech provider answers with the sentence it was asked to voice, so a clip decodes
 * back to the exact text it speaks. That makes order and content assertions possible without an
 * audio decoder.
 */
export function speechClips(events: readonly GenerationEvent[]): SpeechClip[] {
  return events.flatMap((event) =>
    event.payload.type === 'speech-chunk'
      ? [
          {
            index: event.payload.index,
            final: event.payload.final,
            text: Buffer.from(event.payload.data, 'base64').toString('utf8'),
          },
        ]
      : [],
  );
}

export class ChatApp {
  readonly userId: string;
  private readonly app: Hono<AppContext>;

  private constructor(userId: string) {
    this.userId = userId;
    const currentUser = rpcUser(userId);
    this.app = new Hono<AppContext>()
      .onError(apiErrorHandler)
      .use(requestIdMiddleware)
      .use(validationErrorMiddleware)
      .use('*', async (c, next) => {
        c.set('auth', { user: currentUser, userId, credential: 'session', scopes: [] });
        await next();
      })
      .route('/api/chats', chatsRoutes);
  }

  static async create(): Promise<ChatApp> {
    const id = randomUUID();
    await authDb
      .insertInto('user')
      .values({ id, name: 'Chat App Test User', email: `${id}@chat-app.test` })
      .execute();
    await acquireGenerationEventListener();
    return new ChatApp(id);
  }

  /** The same app as another real user, for ownership checks. */
  static async other(): Promise<ChatApp> {
    return ChatApp.create();
  }

  request(path: string, init?: RequestInit): Promise<Response> {
    return Promise.resolve(this.app.request(`/api/chats${path}`, init));
  }

  get(path: string): Promise<Response> {
    return this.request(path);
  }

  send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<Response> {
    return this.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  /** Run a generation to its end and fold the events the way the app does. */
  async stream(path: string, body: Record<string, unknown> & { generationId?: string }) {
    const generationId = body.generationId ?? randomUUID();
    const response = await this.send('POST', path, { ...body, generationId });
    return { generationId, ...(await this.read(response, generationId)) };
  }

  async read(response: Response, generationId: string): Promise<SseResult> {
    return { response, ...parseSseBody(await response.text(), generationId) };
  }

  /** Open a stream and report when each event reached the client, not just which events came. */
  async streamTimed(
    path: string,
    body: Record<string, unknown>,
  ): Promise<{ at: number; event: GenerationEvent }[]> {
    const response = await this.send('POST', path, { ...body, generationId: randomUUID() });
    const startedAt = performance.now();
    const timed: { at: number; event: GenerationEvent }[] = [];
    for await (const event of readGenerationEvents(response)) {
      timed.push({ at: performance.now() - startedAt, event });
    }
    return timed;
  }

  async seedChat(
    messages: readonly { role: 'user' | 'assistant'; content: string }[] = [],
    title = 'Seeded chat',
  ) {
    const chat = await ChatRepository.create(db, { userId: this.userId, title });
    const stored = [];
    let parentMessageId: string | null = null;
    for (const message of messages) {
      const row: Awaited<ReturnType<typeof ChatRepository.insertMessage>> =
        await ChatRepository.insertMessage(db, {
          chatId: chat.id,
          authorUserId: this.userId,
          role: message.role,
          content: message.content,
          parentMessageId,
        });
      stored.push(row);
      parentMessageId = row.id;
    }
    return { chat, messages: stored };
  }

  async close(): Promise<void> {
    await authDb.deleteFrom('user').where('id', '=', this.userId).execute();
    await releaseGenerationEventListener();
  }
}
