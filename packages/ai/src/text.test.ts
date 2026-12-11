import { openRouterCompletionUsage } from '@hominem/utils/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  createStructuredChatCompletion,
  getStructuredOutputUsage,
  streamChatCompletion,
  StructuredOutputError,
} from './text';

const createChatSend = vi.fn();

vi.mock('./shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./shared')>();
  return {
    ...actual,
    createOpenRouterClient: () => ({
      chat: {
        send: createChatSend,
      },
    }),
  };
});

describe('createStructuredChatCompletion', () => {
  it('allows optional fields to be absent and validates the response with Zod', async () => {
    createChatSend.mockResolvedValueOnce({
      model: 'model',
      usage: openRouterCompletionUsage,
      choices: [{ message: { content: JSON.stringify({ required: 'present' }) } }],
    });

    await expect(
      createStructuredChatCompletion({
        model: 'model',
        messages: [{ role: 'user', content: 'hello' }],
        schema: z.object({ required: z.string(), optional: z.string().optional() }),
        schemaName: 'optional_fields',
      }),
    ).resolves.toMatchObject({ output: { required: 'present' } });

    expect(createChatSend.mock.calls[0]?.[0]).not.toHaveProperty(
      'responseFormat.jsonSchema.strict',
    );
  });

  it.each([
    ['openai/gpt-5-mini', { effort: 'minimal' }],
    ['z-ai/glm-5.3-flash', { effort: 'low' }],
    ['model', { effort: 'none' }],
    ['meta/muse-spark-1.3', undefined],
  ])('asks %s only for reasoning it supports', async (model, reasoning) => {
    createChatSend.mockClear();
    createChatSend.mockResolvedValueOnce({
      model,
      usage: openRouterCompletionUsage,
      choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
    });

    await createStructuredChatCompletion({
      model,
      messages: [{ role: 'user', content: 'hello' }],
      schema: z.object({ ok: z.boolean() }),
      schemaName: 'test_schema',
    });

    expect(createChatSend.mock.calls[0]?.[0].chatRequest.reasoning).toEqual(reasoning);
  });

  it('retains usage when json parsing fails after the provider responds', async () => {
    createChatSend.mockResolvedValueOnce({
      model: 'model',
      usage: openRouterCompletionUsage,
      choices: [{ message: { content: '{not-json' } }],
    });

    const result = createStructuredChatCompletion({
      model: 'model',
      messages: [{ role: 'user', content: 'hello' }],
      schema: z.object({ ok: z.boolean() }),
      schemaName: 'test_schema',
    });

    await expect(result).rejects.toBeInstanceOf(StructuredOutputError);
    await expect(result).rejects.toMatchObject({
      usage: expect.objectContaining({
        totalTokens: 15,
        costUsd: 0.25,
      }),
    });
  });

  it('retains usage when schema validation fails after the provider responds', async () => {
    createChatSend.mockResolvedValueOnce({
      model: 'model',
      usage: {
        ...openRouterCompletionUsage,
        promptTokens: 6,
        completionTokens: 4,
        totalTokens: 10,
        cost: 0,
      },
      choices: [{ message: { content: JSON.stringify({ ok: 'nope' }) } }],
    });

    const result = createStructuredChatCompletion({
      model: 'model',
      messages: [{ role: 'user', content: 'hello' }],
      schema: z.object({ ok: z.boolean() }),
      schemaName: 'test_schema',
    });

    await expect(result).rejects.toBeInstanceOf(StructuredOutputError);
    await expect(result).rejects.toMatchObject({
      message: expect.stringContaining('ok: Invalid input'),
      usage: expect.objectContaining({
        totalTokens: 10,
        costUsd: 0,
      }),
    });
  });
});

describe('streamChatCompletion', () => {
  beforeEach(() => {
    createChatSend.mockReset();
  });

  it('passes a signal instead of timeoutMs to the SDK', async () => {
    async function* emptyStream() {}
    createChatSend.mockResolvedValueOnce(emptyStream());

    const generator = streamChatCompletion({
      model: 'model',
      messages: [{ role: 'user', content: 'hello' }],
    });
    await generator.next();

    expect(createChatSend).toHaveBeenCalledOnce();
    const options = createChatSend.mock.calls[0]?.[1];
    expect(options).toMatchObject({ signal: expect.any(AbortSignal) });
    expect(options.timeoutMs).toBeUndefined();
  });

  it('aborts the composed signal when the caller-supplied signal aborts', async () => {
    async function* emptyStream() {}
    createChatSend.mockResolvedValueOnce(emptyStream());

    const controller = new AbortController();
    const generator = streamChatCompletion(
      { model: 'model', messages: [{ role: 'user', content: 'hello' }] },
      { signal: controller.signal },
    );
    await generator.next();

    const options = createChatSend.mock.calls[0]?.[1];
    const composedSignal: AbortSignal = options.signal;
    expect(composedSignal.aborted).toBe(false);

    controller.abort(new Error('caller cancelled'));
    expect(composedSignal.aborted).toBe(true);
  });
});

describe('getStructuredOutputUsage', () => {
  it('reads usage from either a successful result or a structured-output error', () => {
    const usage = {
      provider: 'openrouter' as const,
      model: 'model',
      promptTokens: 1,
      outputTokens: 2,
      totalTokens: 3,
      reportedTotalTokens: null,
      costUsd: null,
      cachedPromptTokens: null,
      reasoningTokens: null,
    };

    expect(getStructuredOutputUsage({ output: { ok: true }, usage })).toBe(usage);
    expect(getStructuredOutputUsage(new StructuredOutputError('bad', { usage }))).toBe(usage);
  });
});
