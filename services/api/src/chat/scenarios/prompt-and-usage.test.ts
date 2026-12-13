import { AIUsageEventRepository } from '@hominem/db/ai';
import { db } from '@hominem/db/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ChatApp } from '../../testkit/chat-app';
import {
  clearRecordedProviderRequests,
  recordedProviderRequests,
} from '../../testkit/scripted-providers';

const recordedMessages = z.array(z.object({ role: z.string(), content: z.unknown() }));

function lastChatRequest() {
  const request = recordedProviderRequests().at(-1);
  if (!request) throw new Error('The model was never called');
  const messages = recordedMessages.parse(request.messages ?? []);
  return { request, messages };
}

describe('what the model is asked, and what it costs', () => {
  let app: ChatApp;
  beforeAll(async () => {
    app = await ChatApp.create();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(clearRecordedProviderRequests);

  it('asks for the full in-depth answer when the user picks a deep reply', async () => {
    await app.stream('/start-stream', {
      title: 'Deep',
      message: 'Hello SCRIPT:SAY=Sure.',
      responseLength: 'deep',
    });

    const { request, messages } = lastChatRequest();
    expect(messages[0]?.role).toBe('system');
    expect(String(messages[0]?.content)).toContain('at least sixteen hundred words');
    // The token ceiling does not change with length; the prompt does.
    expect(request.max_tokens).toBe(32_000);
    expect(String(messages.at(-1)?.content)).toMatch(/Give the full in-depth answer/);
  });

  it('keeps the system prompt short for a brief reply', async () => {
    await app.stream('/start-stream', {
      title: 'Brief',
      message: 'Hello SCRIPT:SAY=Sure.',
      responseLength: 'brief',
    });
    const { messages } = lastChatRequest();
    expect(String(messages[0]?.content)).not.toContain('at least sixteen hundred words');
  });

  it('records a usage event for a committed reply', async () => {
    const before = await AIUsageEventRepository.getSummary(db, { userId: app.userId });
    await app.stream('/start-stream', { title: 'Cost', message: 'Hello SCRIPT:SAY=Hi.' });
    const after = await AIUsageEventRepository.getSummary(db, { userId: app.userId });
    expect(after.succeededCount).toBeGreaterThan(before.succeededCount);
  });

  it('records the failure when the provider rejects the turn', async () => {
    const before = await AIUsageEventRepository.getSummary(db, { userId: app.userId });
    const result = await app.stream('/start-stream', {
      title: 'Broken',
      message: 'Hello SCRIPT:PROVIDER_FAIL-USAGE',
    });
    const after = await AIUsageEventRepository.getSummary(db, { userId: app.userId });
    expect(result.state.phase).toBe('failed');
    expect(after.failedCount).toBeGreaterThan(before.failedCount);
  });
});
