import type { ChatUsage } from '@hominem/ai';
import { streamChatCompletion } from '@hominem/ai';
import {
  MAX_TOOL_CALLS_PER_GENERATION,
  TOOL_CALL_LIMIT_REACHED_MESSAGE,
} from '@hominem/chat/server';
import { openRouterCompletionUsage } from '@hominem/utils/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { CapabilityDefinition } from '../application/capability';
import type { McpToolResult } from '../mcp/tool-registry';
import { executeGenerationTurn, ToolInputError } from './chat-generation-engine';
import { chatToolName } from './chat-tool-name';

vi.mock('@hominem/ai', () => ({
  streamChatCompletion: vi.fn(),
  getChatCompletionUsage: vi.fn((chunk: { usage?: ChatUsage }) => chunk.usage ?? null),
}));

const mockedStream = vi.mocked(streamChatCompletion);

type StreamChunk =
  Awaited<ReturnType<typeof streamChatCompletion>> extends AsyncIterable<infer T> ? T : never;

async function* chunks(values: readonly StreamChunk[]) {
  yield* values;
}

describe('chat generation service', () => {
  beforeEach(() => mockedStream.mockReset());

  it('rejects a model-requested tool outside the validated plan', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-plan-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    { index: 0, id: 'call-1', function: { name: 'write', arguments: '{}' } },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-plan-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'blocked' } }],
          },
        ]),
      );

    const callTool = vi.fn();
    const save = vi.fn().mockImplementation(({ result }: { result: unknown }) => result);
    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [
        { type: 'function', function: { name: 'write', description: 'write', parameters: {} } },
      ],
      toolPlan: [{ tool: 'lookup', purpose: 'Resolve context', dependsOn: [] }],
      toolRuntime: { callTool, getToolDefinition: vi.fn(() => undefined) },
      effectStore: { get: vi.fn().mockResolvedValue(null), save },
    });

    expect(callTool).not.toHaveBeenCalled();
    expect(result.assistantText).toBe('blocked');
    expect(save.mock.calls[0]?.[0].result.content).toContain('TOOL_PLAN_VIOLATION');
  });

  describe('a write with no preceding read', () => {
    const writeDefinition = (
      overrides: Partial<CapabilityDefinition> = {},
    ): CapabilityDefinition => ({
      name: 'create_thing',
      title: 'Create a thing',
      description: 'Creates a thing.',
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      readOnly: false,
      scopes: ['task:write'],
      resultCap: 1,
      ...overrides,
    });

    const runWrite = async (definition: CapabilityDefinition) => {
      mockedStream
        .mockReturnValueOnce(
          chunks([
            {
              created: 0,
              id: 'chunk-write-1',
              model: 'model-1',
              object: 'chat.completion.chunk',
              choices: [
                {
                  index: 0,
                  finishReason: null,
                  delta: {
                    toolCalls: [
                      {
                        index: 0,
                        id: 'call-1',
                        function: { name: 'create_thing', arguments: '{}' },
                      },
                    ],
                  },
                },
              ],
            },
          ]),
        )
        .mockReturnValueOnce(
          chunks([
            {
              created: 0,
              id: 'chunk-write-2',
              model: 'model-1',
              object: 'chat.completion.chunk',
              choices: [{ index: 0, finishReason: null, delta: { content: 'done' } }],
            },
          ]),
        );
      const toolResult: McpToolResult = {
        content: [{ type: 'text', text: '{}' }],
        structuredContent: {},
      };
      const callTool = vi.fn().mockResolvedValue(toolResult);
      const save = vi.fn().mockImplementation(({ result }: { result: unknown }) => result);
      await executeGenerationTurn({
        userId: 'user-1',
        generationId: 'generation-1',
        chatId: 'chat-1',
        model: 'model-1',
        messages: [{ role: 'user', content: 'make a thing' }],
        tools: [
          {
            type: 'function',
            function: { name: 'create_thing', description: 'create', parameters: {} },
          },
        ],
        toolPlan: [{ tool: 'create_thing', purpose: 'Create it', dependsOn: [] }],
        toolRuntime: { callTool, getToolDefinition: vi.fn(() => definition) },
        effectStore: { get: vi.fn().mockResolvedValue(null), save },
      });
      return { callTool, save };
    };

    it('is rejected by default', async () => {
      const { callTool, save } = await runWrite(writeDefinition());

      expect(callTool).not.toHaveBeenCalled();
      expect(save.mock.calls[0]?.[0].result.content).toContain('requires a preceding read-only');
    });

    it('runs when the tool is a standalone write', async () => {
      const { callTool } = await runWrite(writeDefinition({ standaloneWrite: true }));

      expect(callTool).toHaveBeenCalledTimes(1);
    });
  });

  it('blocks a dependent tool until its prerequisite has completed', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-dependency-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    {
                      index: 0,
                      id: 'call-1',
                      function: { name: 'detail', arguments: '{"id":"person-1"}' },
                    },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-dependency-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'needs lookup' } }],
          },
        ]),
      );

    const callTool = vi.fn();
    const save = vi.fn().mockImplementation(({ result }: { result: unknown }) => result);
    await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [
        { type: 'function', function: { name: 'detail', description: 'detail', parameters: {} } },
      ],
      toolPlan: [
        { tool: 'lookup', purpose: 'Resolve context', dependsOn: [] },
        { tool: 'detail', purpose: 'Load detail', dependsOn: ['lookup'] },
      ],
      toolRuntime: { callTool, getToolDefinition: vi.fn(() => undefined) },
      effectStore: { get: vi.fn().mockResolvedValue(null), save },
    });

    expect(callTool).not.toHaveBeenCalled();
    expect(save.mock.calls[0]?.[0].result.content).toContain(
      'waiting for prerequisite tool(s): lookup',
    );
  });

  it('executes a tool, appends its result, and continues the next model turn', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    {
                      index: 0,
                      id: 'call-1',
                      function: { name: 'lookup', arguments: '{"q":"x"}' },
                    },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'answer' } }],
          },
        ]),
      );

    const callTool = vi.fn().mockResolvedValue({ content: [{ type: 'text', text: 'result' }] });
    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [
        { type: 'function', function: { name: 'lookup', description: 'lookup', parameters: {} } },
      ],
      toolRuntime: {
        callTool,
        getToolDefinition: vi.fn(() => undefined),
      },
    });

    expect(result.assistantText).toBe('answer');
    expect(callTool).toHaveBeenCalledWith(
      'user-1',
      'lookup',
      { q: 'x' },
      {
        idempotencyKey: 'generation-1:generation-1:0:call-1',
      },
    );
    expect(mockedStream).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        messages: expect.arrayContaining([
          { role: 'tool', toolCallId: 'call-1', content: 'result' },
        ]),
      }),
      expect.anything(),
    );
  });

  // Regression: offered at once, the live model called task_delete with a made-up id before
  // listing, was refused, and gave up. A tool whose lookup has not run is no longer offered.
  it('offers a dependent tool only after the lookup it depends on has completed', async () => {
    const toolCall = (id: string, name: string): StreamChunk => ({
      created: 0,
      id: `chunk-${id}`,
      model: 'model-1',
      object: 'chat.completion.chunk',
      choices: [
        {
          index: 0,
          finishReason: null,
          delta: { toolCalls: [{ index: 0, id, function: { name, arguments: '{}' } }] },
        },
      ],
    });
    mockedStream.mockReturnValueOnce(chunks([toolCall('call-1', 'lookup')])).mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-text',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, finishReason: null, delta: { content: 'done' } }],
        },
      ]),
    );
    const readDefinition = (
      name: string,
      guidance?: CapabilityDefinition['guidance'],
    ): CapabilityDefinition => ({
      name,
      title: name,
      description: name,
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      readOnly: true,
      scopes: ['task:read'],
      resultCap: 1,
      guidance,
    });
    const definitions: Record<string, CapabilityDefinition> = {
      lookup: readDefinition('lookup'),
      detail: readDefinition('detail', {
        whenToUse: 'x',
        whenNotToUse: 'y',
        dependencies: [{ tool: 'lookup', reason: 'resolve id', provides: ['id'] }],
      }),
    };
    const offered = (call: number) =>
      (mockedStream.mock.calls[call]?.[0].tools ?? []).map(chatToolName);

    await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [
        { type: 'function', function: { name: 'lookup', description: 'l', parameters: {} } },
        { type: 'function', function: { name: 'detail', description: 'd', parameters: {} } },
      ],
      toolPlan: [
        { tool: 'lookup', purpose: 'Resolve', dependsOn: [] },
        { tool: 'detail', purpose: 'Load', dependsOn: ['lookup'] },
      ],
      toolRuntime: {
        callTool: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: '{}' }] }),
        getToolDefinition: vi.fn((name: string) => definitions[name]),
      },
    });

    expect(offered(0)).toEqual(['lookup']);
    expect(offered(1)).toEqual(['lookup', 'detail']);
  });

  it('terminates at the tool-call cap when the model keeps re-invoking the same tool', async () => {
    const toolCallChunk: StreamChunk = {
      created: 0,
      id: 'chunk-loop',
      model: 'model-1',
      object: 'chat.completion.chunk',
      choices: [
        {
          index: 0,
          finishReason: null,
          delta: {
            toolCalls: [
              { index: 0, id: 'call-loop', function: { name: 'lookup', arguments: '{}' } },
            ],
          },
        },
      ],
    };
    // Every provider turn re-emits the same tool call — the loop we saw in
    // production where flash-lite kept calling social_engagement_summary.
    mockedStream.mockImplementation(() => chunks([toolCallChunk]));

    const callTool = vi.fn().mockResolvedValue({ content: [{ type: 'text', text: 'result' }] });
    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      toolRuntime: {
        callTool,
        getToolDefinition: vi.fn(() => undefined),
      },
    });

    expect(callTool).toHaveBeenCalledTimes(MAX_TOOL_CALLS_PER_GENERATION);
    expect(result.assistantText).toBe(TOOL_CALL_LIMIT_REACHED_MESSAGE);
    expect(result.pendingToolCall).toBeNull();
  });

  it('fails the turn instead of hanging forever when a tool call never resolves', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [
            {
              index: 0,
              finishReason: 'tool_calls',
              delta: {
                toolCalls: [
                  { index: 0, id: 'call-1', function: { name: 'lookup', arguments: '{}' } },
                ],
              },
            },
          ],
        },
      ]),
    );

    const callTool = vi.fn(() => new Promise<McpToolResult>(() => {}));

    await expect(
      executeGenerationTurn({
        userId: 'user-1',
        generationId: 'generation-1',
        chatId: 'chat-1',
        model: 'model-1',
        messages: [{ role: 'user', content: 'question' }],
        tools: [
          { type: 'function', function: { name: 'lookup', description: 'lookup', parameters: {} } },
        ],
        toolRuntime: {
          callTool,
          getToolDefinition: vi.fn(() => undefined),
        },
        effectTimeoutsMs: { 'execute-tool': 5 },
      }),
    ).rejects.toThrow('Effect command "execute-tool" did not complete within 5ms');
  });

  it('stops before consuming provider output when cancellation is already requested', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, finishReason: null, delta: { content: 'ignored' } }],
        },
      ]),
    );
    const isCancelled = vi.fn(() => true);
    const append = vi.fn(async () => null);

    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      cancellation: { isRequested: isCancelled },
      eventStore: { append },
    });

    expect(result.assistantText).toBe('');
    // Stop already closed the run, so the engine has nothing left to write.
    expect(append).not.toHaveBeenCalled();
    expect(isCancelled).toHaveBeenCalled();
    expect(mockedStream).toHaveBeenCalledOnce();
  });

  it('reuses a persisted tool effect without invoking the tool again', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    { index: 0, id: 'call-1', function: { name: 'write', arguments: '{}' } },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'done' } }],
          },
        ]),
      );
    const callTool = vi.fn();
    const get = vi.fn().mockResolvedValue({
      callId: 'call-1',
      toolName: 'write',
      content: 'already done',
      error: false,
    });

    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'write' }],
      tools: [
        { type: 'function', function: { name: 'write', description: 'write', parameters: {} } },
      ],
      toolRuntime: {
        callTool,
        getToolDefinition: vi.fn(() => undefined),
      },
      effectStore: {
        get,
        save: vi.fn(),
      },
    });

    expect(callTool).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledWith({
      generationId: 'generation-1',
      idempotencyKey: 'generation-1:generation-1:0:call-1',
      toolName: 'write',
    });
    expect(result.toolCallRecords[0]).toMatchObject({ executionStatus: 'completed' });
  });

  it('maps live events, aggregates usage, and forwards durable records', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [
            {
              index: 0,
              finishReason: null,
              delta: { content: 'answer', reasoning: 'thinking' },
            },
          ],
          usage: {
            ...openRouterCompletionUsage,
            promptTokens: 1,
            completionTokens: 2,
            totalTokens: 3,
            cost: null,
          },
        },
        {
          created: 0,
          id: 'chunk-2',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, finishReason: null, delta: {} }],
          usage: {
            ...openRouterCompletionUsage,
            promptTokens: 1,
            completionTokens: 2,
            totalTokens: 3,
            cost: null,
          },
        },
      ]),
    );
    const liveEvents: string[] = [];
    const durableEvents: string[] = [];
    const appendEvent = vi.fn(
      async ({
        event,
        idempotencyKey,
      }: {
        event: Parameters<
          NonNullable<Parameters<typeof executeGenerationTurn>[0]['eventStore']>['append']
        >[0]['event'];
        idempotencyKey: string;
      }) => ({
        id: `event-${durableEvents.length + 1}`,
        generationId: 'generation-1',
        sequence: durableEvents.length + 1,
        type: event.type,
        payload: event,
        idempotencyKey,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      eventStore: { append: appendEvent },
      durableEvents: {
        accept: (event) => {
          durableEvents.push(event.type);
        },
      },
      liveEvents: {
        accept: (event) => {
          liveEvents.push(event.type);
        },
      },
    });

    expect(result.assistantText).toBe('answer');
    expect(result.reasoningText).toBe('thinking');
    expect(result.usage?.totalTokens).toBe(6);
    // A plain text-only turn (no tool calls) never reaches eventStore.append:
    // the only phase transitions the machine would persist for it —
    // phase_changed:running (on start) and phase_changed:saving (on save) —
    // are skipped in the persist handler because chat-generation.service.ts's
    // executeGeneration already durably appends both of those itself.
    expect(appendEvent).not.toHaveBeenCalled();
    expect(durableEvents).toHaveLength(0);
    expect(liveEvents).toEqual(expect.arrayContaining(['text-delta', 'reasoning-delta']));
  });

  it('skips configured start, terminal, and running/saving phase persistence', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, finishReason: null, delta: { content: 'answer' } }],
        },
      ]),
    );
    const appendEvent = vi.fn();

    await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      eventStore: { append: appendEvent },
    });

    // generation.started/committed, and phase_changed:running/saving, are
    // all durably appended by chat-generation.service.ts's executeGeneration
    // itself — a plain text-only turn has nothing left for the engine's own
    // eventStore to persist.
    expect(appendEvent).not.toHaveBeenCalled();
  });

  it('returns failed tool results for malformed arguments and non-Error failures', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    { index: 0, id: 'call-1', function: { name: 'lookup', arguments: '[]' } },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'done' } }],
          },
        ]),
      );

    const callTool = vi.fn().mockRejectedValue('boom');
    const save = vi.fn().mockImplementation(({ result }: { result: unknown }) => result);
    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      toolRuntime: { callTool, getToolDefinition: vi.fn(() => undefined) },
      effectStore: { get: vi.fn().mockResolvedValue(null), save },
    });

    expect(result.toolCallRecords).toEqual([
      expect.objectContaining({ executionStatus: 'failed', args: {} }),
    ]);
    expect(save.mock.calls[0]?.[0].result.content).toBe(
      JSON.stringify({ error: 'Tool call failed' }),
    );
  });

  it('classifies malformed JSON arguments and never invokes the tool', async () => {
    mockedStream
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-1',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [
              {
                index: 0,
                finishReason: null,
                delta: {
                  toolCalls: [
                    { index: 0, id: 'call-1', function: { name: 'lookup', arguments: '{' } },
                  ],
                },
              },
            ],
          },
        ]),
      )
      .mockReturnValueOnce(
        chunks([
          {
            created: 0,
            id: 'chunk-2',
            model: 'model-1',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, finishReason: null, delta: { content: 'done' } }],
          },
        ]),
      );
    const callTool = vi.fn();
    const save = vi.fn().mockImplementation(({ result }: { result: unknown }) => result);

    await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'question' }],
      tools: [],
      toolRuntime: { callTool, getToolDefinition: vi.fn(() => undefined) },
      effectStore: { get: vi.fn().mockResolvedValue(null), save },
    });

    expect(callTool).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        result: expect.objectContaining({ error: true }),
      }),
    );
    expect(new ToolInputError('lookup')).toMatchObject({
      name: 'ToolInputError',
      category: 'tool_input',
    });
  });

  it('previews a confirmation-required tool and returns its pending call', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [
            {
              index: 0,
              finishReason: null,
              delta: {
                toolCalls: [
                  { index: 0, id: 'call-1', function: { name: 'forget', arguments: '{}' } },
                ],
              },
            },
          ],
        },
      ]),
    );
    const preview = vi.fn().mockResolvedValue({ recordId: 'record-1' });
    const definition: CapabilityDefinition = {
      name: 'forget',
      title: 'Forget',
      description: 'Forget a record',
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      readOnly: false,
      scopes: [],
      resultCap: 1,
      requiresConfirmation: true,
      preview,
    };

    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'forget it' }],
      tools: [],
      toolRuntime: {
        callTool: vi.fn(),
        getToolDefinition: vi.fn(() => definition),
      },
    });

    expect(preview).toHaveBeenCalledWith('user-1', {});
    expect(result.pendingToolCall).toMatchObject({
      toolCallId: 'call-1',
      preview: { recordId: 'record-1' },
    });
    expect(result.toolCallRecords).toContainEqual(
      expect.objectContaining({
        toolCallId: 'call-1',
        confirmationStatus: 'pending',
        executionStatus: 'pending',
        preview: { recordId: 'record-1' },
      }),
    );
  });

  it('converts a non-Error preview failure into an error result', async () => {
    mockedStream.mockReturnValueOnce(
      chunks([
        {
          created: 0,
          id: 'chunk-1',
          model: 'model-1',
          object: 'chat.completion.chunk',
          choices: [
            {
              index: 0,
              finishReason: null,
              delta: {
                toolCalls: [
                  { index: 0, id: 'call-1', function: { name: 'forget', arguments: '{}' } },
                ],
              },
            },
          ],
        },
      ]),
    );
    const definition: CapabilityDefinition = {
      name: 'forget',
      title: 'Forget',
      description: 'Forget a record',
      inputSchema: z.object({}),
      outputSchema: z.object({}),
      readOnly: false,
      scopes: [],
      resultCap: 1,
      requiresConfirmation: true,
      preview: vi.fn().mockRejectedValue('preview failed'),
    };

    const result = await executeGenerationTurn({
      userId: 'user-1',
      generationId: 'generation-1',
      chatId: 'chat-1',
      model: 'model-1',
      messages: [{ role: 'user', content: 'forget it' }],
      tools: [],
      toolRuntime: { callTool: vi.fn(), getToolDefinition: vi.fn(() => definition) },
    });

    expect(result.pendingToolCall).toMatchObject({
      toolCallId: 'call-1',
      preview: null,
    });
  });
});

describe('generation event ownership', () => {
  // Writer for every durable history event type. 'execute' = persisted by
  // chat-generation-execute.ts in its transactional path (the engine drops
  // the machine's copy); 'engine' = the machine's copy passes through the
  // engine filter into the per-event eventStore. 'split' = writer depends on
  // the phase (see phase assertions below). Add a row here before adding a
  // payload variant — the exhaustiveness test fails until you do.
  const EVENT_WRITERS = {
    'generation.started': 'execute',
    'generation.accepted': 'execute',
    'generation.phase_changed': 'split',
    'generation.cancel_requested': 'engine',
    'generation.checkpointed': 'engine',
    'tool.requested': 'engine',
    'tool.completed': 'engine',
    'tool.failed': 'engine',
    'confirmation.required': 'engine',
    'confirmation.approved': 'engine',
    'confirmation.rejected': 'engine',
    'generation.retry_scheduled': 'engine',
    'generation.committed': 'execute',
    'generation.cancelled': 'execute',
    'generation.failed': 'execute',
  } as const;

  it('classifies every history event variant', async () => {
    const { GenerationHistoryEventPayloadSchema } = await import('@hominem/chat');
    const optionTypes = GenerationHistoryEventPayloadSchema.options
      .map((option) => option.shape.type.value)
      .sort();
    expect(Object.keys(EVENT_WRITERS).sort()).toEqual(optionTypes);
  });

  it('drops exactly the execute-owned boundary events', async () => {
    const { isExecuteOwnedEvent } = await import('./chat-generation-engine');
    for (const [type, writer] of Object.entries(EVENT_WRITERS)) {
      if (type === 'generation.phase_changed') continue;
      // 'generation.accepted' is execute-only: the machine never emits it,
      // so there is no machine copy for the filter to drop.
      const expected = writer === 'execute' && type !== 'generation.accepted';
      expect(isExecuteOwnedEvent({ type })).toBe(expected);
    }
  });

  it('splits phase_changed by phase', async () => {
    const { isExecuteOwnedEvent } = await import('./chat-generation-engine');
    const phaseEvent = (phase: string) => ({ type: 'generation.phase_changed', phase });

    expect(isExecuteOwnedEvent(phaseEvent('running'))).toBe(true);
    expect(isExecuteOwnedEvent(phaseEvent('saving'))).toBe(true);
    expect(isExecuteOwnedEvent(phaseEvent('awaiting_confirmation'))).toBe(false);
    expect(isExecuteOwnedEvent(phaseEvent('preparing'))).toBe(false);
    expect(isExecuteOwnedEvent(phaseEvent('cancel_requested'))).toBe(true);
  });
});
