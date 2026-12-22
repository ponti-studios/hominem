import type { ChatMessages } from '@hominem/ai';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';

function tool(name: string, output: Record<string, unknown>, needsApproval = false): TestTool {
  return {
    definition: {
      name,
      title: name,
      description: `Runs ${name}.`,
      inputSchema: z.strictObject({}),
      outputSchema: z.record(z.string(), z.unknown()),
      readOnly: !needsApproval,
      scopes: [needsApproval ? 'task:write' : 'task:read'],
      resultCap: 1,
      requiresConfirmation: needsApproval,
    },
    execute: async () => output,
  };
}

const callTurn = (name: string) =>
  multipleToolCallTurn([{ name, id: `call-${name}`, arguments: '{}' }]);

/** What the model was shown, one word per message, so order and pairing are easy to read. */
const outline = (messages: ChatMessages[] | undefined) =>
  messages?.map((message) => {
    if (message.role === 'tool') return `result:${String(message.content)}`;
    if (message.role === 'assistant' && message.toolCalls?.length) {
      return `call:${message.toolCalls.map((call) => call.function.name).join(',')}`;
    }
    return `${message.role}:${String(message.content).slice(0, 12)}`;
  });

describe('what the model remembers of its own lookups', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('sees the results of an earlier turn when the user follows up', async () => {
    const provider = scriptedProvider([
      callTurn('list_things'),
      textTurn('You have a kayak.'),
      textTurn('It is red.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('list_things', { name: 'kayak', color: 'red' }));

    const first = await test.chat.start({ title: 'Things', message: 'My things?' });
    if (!first.chatId) throw new Error('No chat');
    await test.chat.send(first.chatId, { message: 'What color?' });

    expect(outline(provider.messages.at(-1))?.slice(1)).toEqual([
      'user:My things?',
      'call:list_things',
      'result:{"name":"kayak","color":"red"}',
      'assistant:You have a k',
      'user:What color?',
    ]);
  });

  it('still sees what this turn looked up after stopping for approval', async () => {
    const provider = scriptedProvider([
      callTurn('list_things'),
      callTurn('delete_thing'),
      textTurn('Deleted.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(tool('list_things', { id: 7 }));
    test.tools.add(tool('delete_thing', { deleted: 7 }, true));

    const paused = await test.chat.start({ title: 'Delete', message: 'Delete it' });
    const assistant = (await test.inspect(paused.generationId)).messages.find(
      (message) => message.role === 'assistant',
    );
    if (!paused.chatId || !assistant) throw new Error('No confirmation checkpoint');
    const resumed = await test.chat.respondToConfirmation(
      paused.chatId,
      assistant.id,
      'call-delete_thing',
      { approved: true },
    );

    expect(resumed.clientState.phase).toBe('committed');
    expect(outline(provider.messages.at(-1))?.slice(1)).toEqual([
      'user:Delete it',
      'call:list_things',
      'result:{"id":7}',
      'call:delete_thing',
      'result:{"deleted":7}',
    ]);
  });
});
