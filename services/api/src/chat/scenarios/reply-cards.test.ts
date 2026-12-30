import { ChatRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { toChatMessageDtos } from '../../application/chats.mapper';
import type { AppContext } from '../../rpc/middleware/auth';
import { chatMessageRoutes } from '../../rpc/routes/chats.$chatId.message';
import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';

function tool(name: string, extra: Partial<TestTool['definition']> = {}): TestTool {
  return {
    definition: {
      name,
      title: name,
      description: `Runs ${name}.`,
      inputSchema: z.strictObject({}),
      outputSchema: z.record(z.string(), z.unknown()),
      readOnly: true,
      scopes: ['task:read'],
      resultCap: 1,
      ...extra,
    },
    execute: async () => ({ total: 12 }),
  };
}

const card: TestTool['definition']['block'] = (output) => ({
  type: 'list',
  version: 1,
  fallback: 'Groceries',
  data: { title: `Groceries ${z.object({ total: z.number() }).parse(output).total}`, rows: [] },
});

const callTurn = (name: string) =>
  multipleToolCallTurn([{ name, id: `call-${name}`, arguments: '{}' }]);

describe('cards a reply carries', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  // What the app reads back: the chat's messages as the REST route sends them.
  async function assistantReply(chatId: string) {
    const messages = await ChatRepository.getMessages(db, chatId);
    if (!test) throw new Error('No test harness');
    const replies = await toChatMessageDtos(
      messages.filter((m) => m.role === 'assistant'),
      { chatId, ownerUserId: test.userId },
    );
    return replies.at(-1);
  }

  it('stores the card a tool result builds and serves it beside the message', async () => {
    const provider = scriptedProvider([callTurn('spending'), textTurn('You spent $12.')]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('spending', { block: card }));

    const turn = await test.chat.start({ title: 'Spending', message: 'Groceries?' });
    if (!turn.chatId) throw new Error('No chat');

    expect(turn.clientState.phase).toBe('committed');
    expect((await assistantReply(turn.chatId))?.toolResults).toMatchObject([
      { callId: 'call-spending', toolName: 'spending', error: false },
    ]);
    const app = new Hono<AppContext>();
    const userId = test.userId;
    app.use('*', async (c, next) => {
      c.set('auth', {
        userId,
        credential: 'session',
        scopes: [],
        user: {
          id: userId,
          email: 'test@hominem.localhost',
          name: 'Test',
          emailVerified: true,
          image: null,
          isAdmin: false,
          createdAt: '',
          updatedAt: '',
        },
      });
      await next();
    });
    app.route('/:id', chatMessageRoutes);
    const response = await app.request(`/${turn.chatId}/messages`);
    expect(response.status).toBe(200);
    const messages = z
      .array(
        z.object({
          toolResults: z
            .array(z.object({ callId: z.string(), content: z.string(), error: z.boolean() }))
            .optional(),
        }),
      )
      .parse(await response.json());
    expect(messages.find((message) => message.toolResults)?.toolResults).toMatchObject([
      { callId: 'call-spending', content: expect.stringContaining('12'), error: false },
    ]);
    // The model is told the card is there, so it needn't retell it.
    expect(provider.messages.at(-1)?.at(-1)).toMatchObject({
      role: 'tool',
      content: expect.stringContaining('shownToUser'),
    });
    expect((await assistantReply(turn.chatId))?.blocks).toEqual([
      {
        id: 'call-spending',
        source: { toolCallId: 'call-spending' },
        type: 'list',
        version: 1,
        fallback: 'Groceries',
        data: { title: 'Groceries 12', rows: [] },
      },
    ]);
  });

  it('keeps the reply when a card cannot be built', async () => {
    const provider = scriptedProvider([callTurn('spending'), textTurn('You spent $12.')]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(
      tool('spending', {
        block: () => {
          throw new Error('bad output');
        },
      }),
    );

    const turn = await test.chat.start({ title: 'Spending', message: 'Groceries?' });
    if (!turn.chatId) throw new Error('No chat');

    expect(turn.clientState.phase).toBe('committed');
    expect((await assistantReply(turn.chatId))?.blocks).toBeUndefined();
  });

  it('keeps a card from before an approval once the turn resumes', async () => {
    const provider = scriptedProvider([
      callTurn('spending'),
      callTurn('delete_thing'),
      textTurn('Deleted.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('spending', { block: card }));
    test.tools.add(
      tool('delete_thing', { readOnly: false, scopes: ['task:write'], requiresConfirmation: true }),
    );

    const paused = await test.chat.start({ title: 'Delete', message: 'Delete it' });
    if (!paused.chatId) throw new Error('No chat');
    const waiting = await assistantReply(paused.chatId);
    if (!waiting) throw new Error('No confirmation checkpoint');
    await test.chat.respondToConfirmation(paused.chatId, waiting.id, 'call-delete_thing', {
      approved: true,
    });

    expect((await assistantReply(paused.chatId))?.blocks).toMatchObject([{ id: 'call-spending' }]);
  });

  it('replaces the pre-approval card when the approved tool returns the updated list', async () => {
    const listCard =
      (rows: string[]): TestTool['definition']['block'] =>
      () => ({
        type: 'list',
        version: 1,
        fallback: 'Trip',
        data: {
          title: 'Trip',
          rows: rows.map((id) => ({ id, title: id })),
          totalRows: rows.length,
        },
      });
    const provider = scriptedProvider([
      callTurn('list_get'),
      callTurn('remove_thing'),
      textTurn('Removed.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('list_get', { block: listCard(['one', 'two']) }));
    test.tools.add(
      tool('remove_thing', {
        readOnly: false,
        scopes: ['task:write'],
        requiresConfirmation: true,
        block: listCard(['one']),
      }),
    );

    const paused = await test.chat.start({ title: 'Trip', message: 'Remove two' });
    if (!paused.chatId) throw new Error('No chat');
    const waiting = await assistantReply(paused.chatId);
    if (!waiting) throw new Error('No confirmation checkpoint');
    await test.chat.respondToConfirmation(paused.chatId, waiting.id, 'call-remove_thing', {
      approved: true,
    });

    expect((await assistantReply(paused.chatId))?.blocks).toMatchObject([
      {
        id: 'call-remove_thing',
        data: { title: 'Trip', rows: [{ id: 'one', title: 'one' }], totalRows: 1 },
      },
    ]);
  });

  it('replaces the pre-approval card when the approved tool returns an empty list', async () => {
    const listCard =
      (rows: string[]): TestTool['definition']['block'] =>
      () => ({
        type: 'list',
        version: 1,
        fallback: 'Visits',
        data: {
          title: 'My visits',
          rows: rows.map((id) => ({ id, title: id })),
          totalRows: rows.length,
        },
      });
    const provider = scriptedProvider([
      callTurn('list_visits'),
      callTurn('delete_visit'),
      textTurn('Deleted.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('list_visits', { block: listCard(['visit-1']) }));
    test.tools.add(
      tool('delete_visit', {
        readOnly: false,
        scopes: ['task:write'],
        requiresConfirmation: true,
        block: listCard([]),
      }),
    );

    const paused = await test.chat.start({ title: 'Visits', message: 'Delete my visit' });
    if (!paused.chatId) throw new Error('No chat');
    const waiting = await assistantReply(paused.chatId);
    if (!waiting) throw new Error('No confirmation checkpoint');
    await test.chat.respondToConfirmation(paused.chatId, waiting.id, 'call-delete_visit', {
      approved: true,
    });

    expect((await assistantReply(paused.chatId))?.blocks).toMatchObject([
      {
        id: 'call-delete_visit',
        data: { title: 'My visits', rows: [], totalRows: 0 },
      },
    ]);
  });

  it('replaces a list card after its first row is removed, and keeps other lists', async () => {
    const listCard =
      (resource: string, rows: string[]): TestTool['definition']['block'] =>
      () => ({
        type: 'list',
        version: 1,
        fallback: 'Places',
        data: {
          resource,
          title: 'Coffee',
          rows: rows.map((id) => ({ id, title: id })),
          totalRows: rows.length,
        },
      });
    const names = ['read', 'remove', 'other'];
    const provider = scriptedProvider([
      multipleToolCallTurn(names.map((name) => ({ name, id: `call-${name}`, arguments: '{}' }))),
      textTurn('Done.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('read', { block: listCard('place-list:1', ['a', 'b']) }));
    test.tools.add(tool('remove', { block: listCard('place-list:1', ['b']) }));
    test.tools.add(tool('other', { block: listCard('place-list:2', ['b']) }));

    const turn = await test.chat.start({ title: 'Coffee', message: 'Remove a' });
    if (!turn.chatId) throw new Error('No chat');

    expect((await assistantReply(turn.chatId))?.blocks).toMatchObject([
      { id: 'call-remove' },
      { id: 'call-other' },
    ]);
  });

  it('only tells the model about cards the reply will carry', async () => {
    const names = ['first', 'second', 'third', 'fourth'];
    const provider = scriptedProvider([
      multipleToolCallTurn(names.map((name) => ({ name, id: `call-${name}`, arguments: '{}' }))),
      textTurn('Done.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    for (const name of names) test.tools.add(tool(name, { block: card }));

    const turn = await test.chat.start({ title: 'Spending', message: 'All four?' });
    if (!turn.chatId) throw new Error('No chat');

    const told = (provider.messages.at(-1) ?? [])
      .filter((message) => message.role === 'tool')
      .map((message) => String(message.content).includes('shownToUser'));
    expect(told).toEqual([true, true, true, false]);
    expect((await assistantReply(turn.chatId))?.blocks).toMatchObject([
      { id: 'call-first' },
      { id: 'call-second' },
      { id: 'call-third' },
    ]);
  });

  it('stops a reply with a card after three sentences, live and saved', async () => {
    const provider = scriptedProvider([
      callTurn('spending'),
      textTurn('One. Two. Three. Four. Five.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('spending', { block: card }));

    const turn = await test.chat.start({ title: 'Spending', message: 'Groceries?' });
    if (!turn.chatId) throw new Error('No chat');

    expect((await assistantReply(turn.chatId))?.content).toBe('One. Two. Three.');
    const live = turn.liveEvents
      .map((event) => (event.type === 'text-delta' ? event.payload.text : ''))
      .join('');
    expect(live).toBe('One. Two. Three.');
  });
});
