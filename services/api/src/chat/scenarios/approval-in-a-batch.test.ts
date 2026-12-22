import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  providerFailureTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';

function tool(name: string, runs: string[], requiresConfirmation = false): TestTool {
  return {
    definition: {
      name,
      title: name,
      description: `Runs ${name}.`,
      inputSchema: z.strictObject({}),
      outputSchema: z.strictObject({ ok: z.boolean() }),
      readOnly: !requiresConfirmation,
      scopes: [requiresConfirmation ? 'task:write' : 'task:read'],
      resultCap: 1,
      requiresConfirmation,
    },
    execute: async () => {
      runs.push(name);
      return { ok: true };
    },
  };
}

const callTurn = (...names: string[]) =>
  multipleToolCallTurn(names.map((name) => ({ name, id: `call-${name}`, arguments: '{}' })));

describe('several tool calls in one model turn', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('still asks before running one that needs approval, then runs it once approved', async () => {
    const runs: string[] = [];
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        callTurn('list_things', 'delete_thing', 'delete_other'),
        textTurn('Deleted.'),
      ]),
    });
    test.tools.add(tool('list_things', runs));
    test.tools.add(tool('delete_thing', runs, true));
    test.tools.add(tool('delete_other', runs, true));

    const paused = await test.chat.start({ title: 'Batch', message: 'Find it and delete it' });

    expect(runs).toEqual(['list_things']);
    const assistant = (await test.inspect(paused.generationId)).messages.find(
      (message) => message.role === 'assistant',
    );
    // Only the call being asked about is shown as waiting, not the one queued behind it.
    expect(
      assistant?.toolCalls?.map(({ toolName, confirmationStatus }) => [
        toolName,
        confirmationStatus,
      ]),
    ).toEqual([
      ['list_things', undefined],
      ['delete_thing', 'pending'],
    ]);
    if (!paused.chatId || !assistant) throw new Error('No confirmation checkpoint');

    const resumed = await test.chat.respondToConfirmation(
      paused.chatId,
      assistant.id,
      'call-delete_thing',
      { approved: true },
    );

    expect(resumed.clientState.phase).toBe('committed');
    expect(runs).toEqual(['list_things', 'delete_thing']);
  });
});

describe('a provider that is briefly unavailable', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('is retried at every step, however many tools have already run', async () => {
    const runs: string[] = [];
    const busy = () => providerFailureTurn('busy', { transient: true });
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        busy(),
        callTurn('list_things'),
        callTurn('list_things'),
        callTurn('list_things'),
        busy(),
        textTurn('Here they are.'),
      ]),
    });
    test.tools.add(tool('list_things', runs));

    const result = await test.chat.start({ title: 'Busy', message: 'List my things' });

    expect(result.clientState.phase).toBe('committed');
    expect(result.clientState.text).toBe('Here they are.');
    const retries = (await test.inspect(result.generationId)).events.filter(
      (event) => event.type === 'generation.retry_scheduled',
    );
    expect(retries).toHaveLength(2);
  });
});
