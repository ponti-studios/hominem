import { LOCATION_TOOL_NAME } from '@hominem/chat';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
} from '../../testkit/chat-generation-harness';

const askTurn = () =>
  multipleToolCallTurn([{ name: LOCATION_TOOL_NAME, id: 'call-location', arguments: '{}' }]);

describe('a question that needs the user’s location', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  async function pauseForLocation(harness: ChatGenerationHarness) {
    const paused = await harness.chat.start({
      title: 'Sunrise',
      message: 'What time is sunrise?',
      canShareLocation: true,
    });
    const assistant = (await harness.inspect(paused.generationId)).messages.find(
      (message) => message.role === 'assistant',
    );
    if (!paused.chatId || !assistant) throw new Error('No location request');
    return { chatId: paused.chatId, assistant };
  }

  it('waits for the phone, then answers with the city it sent', async () => {
    const provider = scriptedProvider([askTurn(), textTurn('Sunrise is at 8:04.')]);
    test = await ChatGenerationHarness.create({ provider });

    const { chatId, assistant } = await pauseForLocation(test);
    expect(provider.offered[0]).toContain(LOCATION_TOOL_NAME);
    expect(assistant.content).toBe('Checking where you are.');

    const resumed = await test.chat.respondToConfirmation(chatId, assistant.id, 'call-location', {
      approved: true,
      location: 'London, England',
    });

    expect(resumed.clientState.phase).toBe('committed');
    expect(JSON.stringify(provider.messages[1])).toContain('London, England');
  });

  it('tells the model the user declined, so it can ask for a city', async () => {
    const provider = scriptedProvider([askTurn(), textTurn('Which city are you in?')]);
    test = await ChatGenerationHarness.create({ provider });

    const { chatId, assistant } = await pauseForLocation(test);
    const resumed = await test.chat.respondToConfirmation(chatId, assistant.id, 'call-location', {
      approved: false,
    });

    expect(resumed.clientState.phase).toBe('committed');
    expect(JSON.stringify(provider.messages[1])).toContain('User rejected tool call');
  });

  it('is not offered to an app that cannot answer it', async () => {
    const provider = scriptedProvider([textTurn('Which city are you in?')]);
    test = await ChatGenerationHarness.create({ provider });

    await test.chat.start({ title: 'Sunrise', message: 'What time is sunrise?' });

    expect(provider.offered[0] ?? []).not.toContain(LOCATION_TOOL_NAME);
  });
});
