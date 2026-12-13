import { afterEach, describe, expect, it } from 'vitest';

import {
  ChatGenerationHarness,
  scriptedProvider,
  textTurn,
} from '../../testkit/chat-generation-harness';

describe('a reply that is already committed', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('stays successful when the embedding queue is down afterwards', async () => {
    let attempts = 0;
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([textTurn('The answer is durable.')]),
      embeddingQueue: {
        add: async () => {
          attempts += 1;
          throw new Error('queue unavailable');
        },
      },
    });

    const result = await test.chat.start({ title: 'Durable', message: 'Hello' });

    expect(result.clientState.phase).toBe('committed');
    const inspected = await test.inspect(result.generationId);
    expect(inspected.run?.status).toBe('committed');
    expect(inspected.messages.map((message) => message.content)).toContain(
      'The answer is durable.',
    );
    expect(attempts).toBeGreaterThan(0);
  });
});
