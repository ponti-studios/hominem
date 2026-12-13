import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';

const SECRET = 'db-password-hunter2';

const explodingTool: TestTool = {
  definition: {
    name: 'risky_write',
    title: 'Risky write',
    description: 'Needs approval, then fails.',
    inputSchema: z.object({}).strict(),
    outputSchema: z.object({}).strict(),
    readOnly: false,
    scopes: ['memory:write'],
    resultCap: 1,
    requiresConfirmation: true,
  },
  execute: async () => {
    throw new Error(`connection refused: ${SECRET}`);
  },
};

describe('a tool the user approved that then fails', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('finishes the reply without leaking the tool error to the client or the database', async () => {
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        multipleToolCallTurn([{ name: 'risky_write', id: 'call-risky', arguments: '{}' }]),
        textTurn('That did not work.'),
      ]),
    });
    test.tools.add(explodingTool);

    const checkpoint = await test.chat.start({ title: 'Risky', message: 'Do the risky thing' });
    const assistant = (await test.inspect(checkpoint.generationId)).messages.find(
      (message) => message.role === 'assistant',
    );
    const call = assistant?.toolCalls?.[0];
    if (!checkpoint.chatId || !assistant || !call) throw new Error('No confirmation checkpoint');

    const resumed = await test.chat.respondToConfirmation(
      checkpoint.chatId,
      assistant.id,
      call.toolCallId,
      { approved: true },
    );

    expect(resumed.clientState.phase).toBe('committed');
    const inspected = await test.inspect(checkpoint.generationId);
    const everythingTheUserOrDbSees = JSON.stringify([
      resumed.events,
      inspected.events,
      inspected.messages,
    ]);
    expect(everythingTheUserOrDbSees).not.toContain(SECRET);
  });
});
