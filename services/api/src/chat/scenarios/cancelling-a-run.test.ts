import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import {
  ChatGenerationHarness,
  providerFailureTurn,
  scriptedProvider,
  textTurn,
} from '../../testkit/chat-generation-harness';

const TERMINAL = ['generation.committed', 'generation.cancelled', 'generation.failed'];

// The provider is holding once the run reports `running`; cancelling any earlier races the run's own
// start-up writes.
async function waitForRunning(test: ChatGenerationHarness, generationId: string) {
  for (let tries = 0; tries < 300; tries += 1) {
    const { run } = await test.inspect(generationId);
    if (run?.status === 'running') return run;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('The run never reached running');
}

function gate() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

describe('cancelling a run', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('leaves a committed run alone: no second terminal decision', async () => {
    test = await ChatGenerationHarness.create({ provider: scriptedProvider([textTurn('Done')]) });
    const result = await test.chat.start({ title: 'Finished', message: 'Hello' });
    const before = await test.inspect(result.generationId);

    const { run } = await test.chat.cancel(result.chatId ?? '', result.generationId);

    expect(run.status).toBe('committed');
    const after = await test.inspect(result.generationId);
    expect(after.events.map((event) => event.type)).toEqual(
      before.events.map((event) => event.type),
    );
    expect(after.events.filter((event) => TERMINAL.includes(event.type))).toHaveLength(1);
  });

  it('does not commit what the provider says after the cancel won', async () => {
    const release = gate();
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([[{ content: 'late provider output', gate: release.promise }]]),
    });
    const generationId = randomUUID();
    const running = test.chat.start({ generationId, title: 'Cancelled', message: 'Hello' });
    const started = await waitForRunning(test, generationId);

    const { response } = await test.chat.cancel(started.chatId, generationId);
    release.open();
    const result = await running;

    expect(response.status).toBe(200);
    // The cancelling request carries the outcome; the cancelled run's own stream simply ends.
    expect(result.events.map((event) => event.payload.type)).not.toContain('generation.committed');
    const inspected = await test.inspect(generationId);
    expect(inspected.run?.status).toBe('cancelled');
    expect(inspected.events.filter((event) => TERMINAL.includes(event.type))).toHaveLength(1);
    expect(inspected.events.map((event) => event.type)).not.toContain('generation.committed');
    expect(inspected.messages.filter((message) => message.role === 'assistant')).toEqual([]);
  });

  it('does not report a failure when the provider errors after the cancel', async () => {
    const release = gate();
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        [{ error: { message: 'Provider blew up late', status: 400 }, gate: release.promise }],
      ]),
    });
    const generationId = randomUUID();
    const running = test.chat.start({ generationId, title: 'Late error', message: 'Hello' });
    const started = await waitForRunning(test, generationId);

    await test.chat.cancel(started.chatId, generationId);
    release.open();
    const result = await running;

    expect(result.events.map((event) => event.payload.type)).not.toContain('generation.failed');
    const types = (await test.inspect(generationId)).events.map((event) => event.type);
    expect(types).not.toContain('generation.failed');
    expect(types.filter((type) => TERMINAL.includes(type))).toEqual(['generation.cancelled']);
  });

  it('still fails normally when nobody cancelled', async () => {
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([providerFailureTurn('Plain failure')]),
    });
    const result = await test.chat.start({ title: 'Failure', message: 'Hello' });
    expect(result.clientState.phase).toBe('failed');
  });
});
