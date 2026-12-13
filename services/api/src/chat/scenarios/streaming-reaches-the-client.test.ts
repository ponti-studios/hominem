import { afterEach, describe, expect, it } from 'vitest';

import { ChatGenerationHarness, scriptedProvider } from '../../testkit/chat-generation-harness';
import { readGenerationEvents } from '../../testkit/sse-reader';

function gate() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

describe('text streaming to the client', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('delivers the first words while the model is still writing the rest', async () => {
    // The model has said its first sentence and is holding on the second. If the engine buffers the
    // model's stream until it ends (as it once did), the first words never arrive and this waits
    // forever; the test timeout is the failure.
    const rest = gate();
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        [
          { content: 'First sentence arrives early. ' },
          { content: 'The rest.', gate: rest.promise },
        ],
      ]),
    });

    const response = await test.chat.startLive({ title: 'Streaming', message: 'Hello' });
    const events = readGenerationEvents(response);
    let text = '';
    let gotEarlyText = false;
    for await (const event of events) {
      if (event.payload.type === 'text-delta') {
        text += event.payload.text;
        if (!gotEarlyText) {
          gotEarlyText = true;
          // The second chunk is still held, so this text can only be the early one.
          expect(text).toContain('First sentence arrives early.');
          rest.open();
        }
      }
    }

    expect(gotEarlyText).toBe(true);
    expect(text).toBe('First sentence arrives early. The rest.');
  });
});
