import { streamChatCompletion } from '@hominem/ai';
import { describe, expect, it } from 'vitest';

import { extractBrainDump } from '../application/capture.service';
import { extractTimeBlock } from '../application/time-block-extraction.service';

// Install/teardown for the whole suite lives in testkit/setup.ts
// (vitest.config.ts setupFiles) — every test file shares one dispatcher
// install rather than managing its own.

async function collect<T>(stream: AsyncIterable<T>) {
  const chunks: T[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
}

describe('scripted OpenRouter provider', () => {
  it('sorts a brain dump into tasks and notes', async () => {
    const { proposal } = await extractBrainDump(
      { text: 'Call the dentist. Remember parked on level 3.', timezone: 'UTC' },
      'Sort this.',
    );
    expect(proposal).toEqual({
      tasks: [{ title: 'Call the dentist' }],
      notes: [{ title: 'parked on level 3', content: 'parked on level 3' }],
    });
  });

  it('returns a deterministic collection tool call', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [{ role: 'user', content: 'Create a collection.' }],
        tools: [
          {
            type: 'function',
            function: { name: 'create_collection', description: 'Create a collection.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.name).toBe('create_collection');
  });

  it('selects the read-only collection listing tool for list requests', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [{ role: 'user', content: 'List my collections.' }],
        tools: [
          {
            type: 'function',
            function: { name: 'list_collections', description: 'List collections.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.name).toBe('list_collections');
  });

  it('routes from the latest user request when earlier history mentions another tool', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'List my collections.' },
          { role: 'assistant', content: 'Here are your collections.' },
          { role: 'user', content: 'Create a private collection.' },
        ],
        tools: [
          {
            type: 'function',
            function: { name: 'create_collection', description: 'Create a collection.' },
          },
          {
            type: 'function',
            function: { name: 'list_collections', description: 'List collections.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.name).toBe('create_collection');
  });

  it('returns a deterministic completion after a tool result', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'Create a collection.' },
          { role: 'assistant', content: null, toolCalls: [] },
          { role: 'tool', content: '{"name":"created"}', toolCallId: 'call-1' },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.content).toBe('The collection was created successfully.');
  });

  it('returns a terminal acknowledgment after a rejected tool request', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [{ role: 'user', content: 'Reject the collection request.' }],
        tools: [
          {
            type: 'function',
            function: { name: 'create_collection', description: 'Create a collection.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.content).toBe('The tool request was rejected.');
    expect(chunks[0]?.choices[0]?.delta?.toolCalls).toBeUndefined();
  });

  it('starts the Omiro confirmation-rejection scenario with a tool call', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          {
            role: 'user',
            content: 'SCRIPT:CONFIRM_REJECT Create a private collection.',
          },
        ],
        tools: [
          {
            type: 'function',
            function: { name: 'create_collection', description: 'Create a collection.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.name).toBe('create_collection');
  });

  it('returns a rejection acknowledgment after a rejected tool result', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'Create a collection.' },
          { role: 'assistant', content: null, toolCalls: [] },
          {
            role: 'tool',
            content: JSON.stringify({ error: 'User rejected tool call' }),
            toolCallId: 'call-1',
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.content).toBe('The tool request was rejected.');
    expect(chunks[0]?.choices[0]?.delta?.toolCalls).toBeUndefined();
  });

  it('scripts a failed read-only tool call for the Browser failure scenario', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'List my collections and reply with SCRIPT:TOOL_FAIL.' },
        ],
        tools: [
          {
            type: 'function',
            function: { name: 'list_collections', description: 'List collections.' },
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.name).toBe('list_collections');
    expect(chunks[0]?.choices[0]?.delta?.toolCalls?.[0]?.function?.arguments).toBe('{invalid');
  });

  it('returns a terminal failure acknowledgment after a failed tool result', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'List my collections and reply with SCRIPT:TOOL_FAIL.' },
          { role: 'assistant', content: null, toolCalls: [] },
          {
            role: 'tool',
            content: JSON.stringify({ error: 'Tool call failed' }),
            toolCallId: 'call-1',
          },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.content).toBe('The tool request failed.');
    expect(chunks[0]?.choices[0]?.delta?.toolCalls).toBeUndefined();
  });

  it('surfaces one provider failure, then serves the scripted retry response', async () => {
    const request = {
      model: 'test-model',
      messages: [{ role: 'user' as const, content: 'SCRIPT:PROVIDER_FAIL' }],
    };

    await expect(collect(streamChatCompletion(request))).rejects.toThrow(
      'Scripted provider failure',
    );

    const retry = await collect(streamChatCompletion(request));
    expect(retry[0]?.choices[0]?.delta?.content).toBe('Scripted response: SCRIPT:PROVIDER_FAIL');
  });

  it('leaves a failure marker in earlier history alone', async () => {
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [
          { role: 'user', content: 'SCRIPT:PROVIDER_FAIL-HISTORY' },
          { role: 'user', content: 'A later message' },
        ],
      }),
    );

    expect(chunks[0]?.choices[0]?.delta?.content).toBe('Scripted response: A later message');
  });

  it('delays the cancel-before-execution control', async () => {
    const startedAt = Date.now();
    await collect(
      streamChatCompletion({
        model: 'test-model',
        responseFormat: { type: 'json_object' },
        messages: [{ role: 'user', content: 'SCRIPT:CANCEL_BEFORE' }],
      }),
    );

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(2_000);
  }, 15_000);

  it('streams controlled Browser recovery frames with deterministic gaps', async () => {
    const startedAt = Date.now();
    const chunks = await collect(
      streamChatCompletion({
        model: 'test-model',
        messages: [{ role: 'user', content: 'SCRIPT:DISCONNECT' }],
      }),
    );

    expect(chunks).toHaveLength(2);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(700);
  });
});

describe('scripted Resend provider', () => {
  it('captures the OTP from a scripted email and returns a scripted id', async () => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        to: 'scripted-providers-test@hominem.test',
        subject: 'Your code',
        text: 'Your verification code is: 123456',
      }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ id: expect.stringMatching(/^scripted-email-/) });

    const { getScriptedEmail } = await import('./scripted-providers');
    expect(getScriptedEmail('scripted-providers-test@hominem.test')?.otp).toBe('123456');
  });

  it('rejects a malformed scripted email body', async () => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ not: 'a valid resend body' }),
    });

    expect(response.status).toBe(400);
  });
});

describe('scripted time-block extraction', () => {
  const extract = (transcript: string) =>
    extractTimeBlock(
      { transcript, referenceDate: '2026-07-25T11:17:00-07:00', timezone: 'America/Los_Angeles' },
      'prompt',
    );

  it('turns plain text into a task by default', async () => {
    const { block } = await extract('Buy milk');
    expect(block).toMatchObject({ primary_intent: 'add_task', title: 'Buy milk' });
  });

  it('returns a fixed event for coffee requests, in the user time zone', async () => {
    const { block } = await extract('Coffee with Priya tomorrow');
    expect(block).toMatchObject({
      primary_intent: 'add_event',
      start_time: '2026-07-26T09:00:00-07:00',
      end_time: '2026-07-26T10:00:00-07:00',
    });
  });

  it('returns windows for search and free-time requests', async () => {
    expect((await extract('What do I have this week')).block).toMatchObject({
      primary_intent: 'search',
      scheduling_window_start: '2026-07-24T17:00:00-07:00',
    });
    expect((await extract('When can I fit a call')).block).toMatchObject({
      primary_intent: 'schedule_gap_fill',
      duration: 30,
    });
  });
});
