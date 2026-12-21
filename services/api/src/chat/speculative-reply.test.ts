import type { ChatStreamChunk, streamChatCompletion } from '@hominem/ai';
import { describe, expect, it, vi } from 'vitest';

import { startSpeculativeReply } from './speculative-reply';

type Request = Parameters<typeof streamChatCompletion>[0];

const tool = (name: string): NonNullable<Request['tools']>[number] => ({
  type: 'function',
  function: { name, description: name },
});

const request: Request = {
  model: 'test-model',
  messages: [{ role: 'user', content: 'What is on my list?' }],
  tools: [tool('task_list'), tool('remember')],
  toolChoice: 'auto',
};

function chunk(delta: ChatStreamChunk['choices'][number]['delta']): ChatStreamChunk {
  return {
    id: 'chunk',
    created: 0,
    model: 'test-model',
    object: 'chat.completion.chunk',
    choices: [{ index: 0, finishReason: null, delta }],
  };
}

const text = chunk({ content: 'Nothing yet.' });
const call = chunk({
  toolCalls: [{ index: 0, id: 'call-1', type: 'function', function: { name: 'task_list' } }],
});

// Answers each model request with the next script, or throws it.
function scripted(...scripts: Array<ChatStreamChunk[] | Error>) {
  const signals: AbortSignal[] = [];
  const stream = vi.fn(async function* (_request: Request, options?: { signal?: AbortSignal }) {
    if (options?.signal) signals.push(options.signal);
    const script = scripts.shift() ?? [];
    if (script instanceof Error) throw script;
    yield* script;
  });
  return { stream, signals };
}

async function collect(stream: AsyncIterable<ChatStreamChunk>) {
  const chunks: ChatStreamChunk[] = [];
  for await (const item of stream) chunks.push(item);
  return chunks;
}

describe('startSpeculativeReply', () => {
  it('answers the same request from the early reply without asking again', async () => {
    const { stream } = scripted([text]);
    const reply = startSpeculativeReply(request, stream);
    reply.settle({ tools: [tool('remember'), tool('task_list')] });

    await expect(collect(reply.streamChat(request))).resolves.toEqual([text]);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['other tools', { tools: [tool('finance_accounts')] }],
    ['a web search', { tools: request.tools, requiresWebSearch: true }],
  ])('stops the early reply when the plan needs %s', async (_name, plan) => {
    const { stream, signals } = scripted([text], [call]);
    const reply = startSpeculativeReply(request, stream);
    reply.settle(plan);

    expect(signals[0]?.aborted).toBe(true);
    await expect(collect(reply.streamChat(request))).resolves.toEqual([call]);
    expect(stream).toHaveBeenCalledTimes(2);
  });

  it('asks again when a tool call is required and the early reply only talked', async () => {
    const { stream } = scripted([text], [call]);
    const reply = startSpeculativeReply(request, stream);

    const answer = reply.streamChat({ ...request, toolChoice: 'required' });

    await expect(collect(answer)).resolves.toEqual([call]);
    expect(stream).toHaveBeenCalledTimes(2);
  });

  it('keeps an early tool call when one is required', async () => {
    const { stream } = scripted([call]);
    const reply = startSpeculativeReply(request, stream);

    const answer = reply.streamChat({ ...request, toolChoice: 'required' });

    await expect(collect(answer)).resolves.toEqual([call]);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it('reports a failure of the early request as the turn’s own, without asking again', async () => {
    const { stream } = scripted(new Error('provider down'), [text]);
    const reply = startSpeculativeReply(request, stream);

    await expect(collect(reply.streamChat(request))).rejects.toThrow('provider down');
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it('answers only the first turn from the early reply', async () => {
    const { stream } = scripted([call], [text]);
    const reply = startSpeculativeReply(request, stream);

    await collect(reply.streamChat(request));

    await expect(collect(reply.streamChat(request))).resolves.toEqual([text]);
  });
});
