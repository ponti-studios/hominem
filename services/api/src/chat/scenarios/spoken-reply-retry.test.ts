import { afterEach, describe, expect, it } from 'vitest';

import {
  ChatGenerationHarness,
  providerFailureTurn,
  scriptedProvider,
  textTurn,
} from '../../testkit/chat-generation-harness';

const ABANDONED = 'The first try says something that turns out to be wrong.';
const ANSWER = 'The second try gives the real answer to the question.';

describe('a spoken reply whose provider turn is retried', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  async function speakWithRetry() {
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        textTurn('Hello there.'),
        // The model gets a sentence out, then the provider rate-limits it mid-turn.
        [...textTurn(ABANDONED), ...providerFailureTurn('rate limited', { transient: true })],
        textTurn(ANSWER),
      ]),
    });
    const first = await test.chat.start({ title: 'Retry', message: 'Hi' });
    if (!first.chatId) throw new Error('No chat was created');
    return test.chat.send(first.chatId, {
      message: 'Tell me something',
      responseModality: 'audio',
    });
  }

  const voiced = (events: Awaited<ReturnType<typeof speakWithRetry>>['events']) =>
    events.flatMap((event) =>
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

  it('commits only the retried reply', async () => {
    const result = await speakWithRetry();
    const committed = result.events.find((event) => event.payload.type === 'generation.committed');
    expect(
      committed?.payload.type === 'generation.committed' && committed.payload.message.content,
    ).toBe(ANSWER);
  });

  it('speaks only the retried reply once the retry starts, numbering its clips from zero', async () => {
    const result = await speakWithRetry();
    const retryAt = result.events.findIndex(
      (event) => event.payload.type === 'generation.retry_scheduled',
    );
    expect(retryAt).toBeGreaterThan(-1);

    const before = voiced(result.events.slice(0, retryAt));
    const after = voiced(result.events.slice(retryAt));

    // The abandoned sentence may already have gone out live before the retry was known.
    expect(before.every((clip) => !clip.final)).toBe(true);
    expect(
      after
        .map((clip) => clip.text.replace(/^audio:/, ''))
        .join(' ')
        .trim(),
    ).toBe(ANSWER);
    expect(after.map((clip) => clip.index)).toEqual(after.map((_, index) => index));
    expect(after.at(-1)?.final).toBe(true);
  });
});
