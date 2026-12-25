import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import {
  convertSchemaToJsonSchema,
  OpenRouterRequestError,
  type AIUsageMetrics,
  type ChatFunctionTool,
  type ChatMessages,
  type ChatStreamChunk,
  streamChatCompletion,
} from '@hominem/ai';
import { parseGenerationWireEvent, type GenerationEvent } from '@hominem/chat';
import {
  createGenerationClientState,
  reduceGenerationClientEvent,
  type GenerationClientState,
} from '@hominem/chat/client';
import { AIUsageEventRepository } from '@hominem/db/ai';
import { ChatRepository } from '@hominem/db/chats';
import { ChatGenerationRepository } from '@hominem/db/chats';
import { authDb, db } from '@hominem/db/core';
import { Hono } from 'hono';

import type { CapabilityDefinition } from '../application/capability';
import type {
  ChatGenerationDependencies,
  ChatGenerationFailureHooks,
  ChatToolRuntime,
} from '../chat/chat-generation-types';
import { createChatGenerationService } from '../chat/chat-generation.service';
import type { ChatToolPlan } from '../mcp/chat-tool-adapter';
import type { McpToolResult } from '../mcp/tool-registry';
import type { AppContext, RpcUser } from '../rpc/middleware/auth';
import { apiErrorHandler } from '../rpc/middleware/error';
import {
  createChatGenerationRoutes,
  createChatStartGenerationRoute,
} from '../rpc/routes/chats.$chatId.generation';
import {
  acquireGenerationEventListener,
  releaseGenerationEventListener,
} from './generation-events-listener';

// Scripted turns speak OpenRouter, not the generation machine: each turn is
// SSE-style stream chunks (content deltas, tool-call deltas, or a thrown
// provider error), and per-turn usage rides on the last chunk the way a
// real usage trailer does. The real OpenRouterChatModel stays in the loop,
// so route tests exercise the production provider path end to end.
type ScriptedToolCallDelta = {
  index: number;
  id?: string;
  name?: string;
  argumentsFragment?: string;
};

type ScriptedChunk = {
  content?: string | null;
  reasoning?: string | null;
  toolCalls?: readonly ScriptedToolCallDelta[];
  error?: { message: string; status?: number };
  // Held until the test resolves it, so a scenario can act (cancel, read, fail) at an exact point
  // in the stream instead of racing a timer.
  gate?: Promise<void>;
};

export type ScriptedProviderTurn = readonly ScriptedChunk[];

export type ScriptedProvider = {
  readonly turns: readonly ScriptedProviderTurn[];
  plan?: ChatToolPlan;
  calls: number;
  cursor: number;
  readonly usage: readonly (AIUsageMetrics | null)[];
  // The model id each provider turn was requested with, in call order.
  readonly models: string[];
  // The tool names offered to the model on each turn, in call order.
  readonly offered: string[][];
  // The conversation sent to the model on each turn, in call order.
  readonly messages: ChatMessages[][];
};

const DEFAULT_TEST_USAGE: AIUsageMetrics = {
  provider: 'openrouter',
  model: 'scripted-model',
  promptTokens: 1,
  outputTokens: 1,
  totalTokens: 2,
  reportedTotalTokens: 2,
  costUsd: 0,
  cachedPromptTokens: null,
  reasoningTokens: null,
};

export function scriptedProvider(
  turns: readonly ScriptedProviderTurn[],
  plan: ChatToolPlan = {
    capabilities: [],
    requiresLookup: false,
    tools: [],
    steps: [],
    usage: null,
  },
  usage: readonly (AIUsageMetrics | null)[] = turns.map(() => DEFAULT_TEST_USAGE),
): ScriptedProvider {
  return {
    turns,
    plan,
    calls: 0,
    cursor: 0,
    usage,
    models: [],
    offered: [],
    messages: [],
  };
}

export function textTurn(text: string, reasoning?: string): ScriptedProviderTurn {
  return [{ content: text, ...(reasoning ? { reasoning } : {}) }];
}

export function fragmentedToolCallTurn(
  name: string,
  id: string,
  argumentFragments: readonly string[],
): ScriptedProviderTurn {
  return argumentFragments.map((argumentsFragment, index) => ({
    toolCalls: [
      {
        index: 0,
        ...(index === 0 ? { id, name } : {}),
        argumentsFragment,
      },
    ],
  }));
}

export function multipleToolCallTurn(
  calls: readonly { name: string; id: string; arguments: string }[],
): ScriptedProviderTurn {
  return [
    {
      toolCalls: calls.map((call, index) => ({
        index,
        id: call.id,
        name: call.name,
        argumentsFragment: call.arguments,
      })),
    },
  ];
}

export function providerFailureTurn(
  message: string,
  options: { transient?: boolean } = {},
): ScriptedProviderTurn {
  // Transient maps to the statuses the real retry classifier treats as
  // retryable (see isTransient in chat-generation-provider.ts).
  return [{ error: { message, status: options.transient ? 429 : 400 } }];
}

function toChunkUsage(usage: AIUsageMetrics | null | undefined) {
  if (usage == null) return undefined;
  return {
    promptTokens: usage.promptTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    ...(usage.costUsd != null ? { cost: usage.costUsd } : {}),
    ...(usage.cachedPromptTokens != null
      ? { promptTokensDetails: { cachedTokens: usage.cachedPromptTokens } }
      : {}),
    ...(usage.reasoningTokens != null
      ? { completionTokensDetails: { reasoningTokens: usage.reasoningTokens } }
      : {}),
  };
}

function toStreamChunk(
  chunk: ScriptedChunk,
  options: { usage?: AIUsageMetrics | null; last?: boolean },
): ChatStreamChunk {
  return {
    id: `scripted-chunk-${Date.now()}`,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'scripted-model',
    ...(options.usage ? { usage: toChunkUsage(options.usage) } : {}),
    choices: [
      {
        index: 0,
        delta: {
          ...(chunk.content != null ? { content: chunk.content } : {}),
          ...(chunk.reasoning != null ? { reasoning: chunk.reasoning } : {}),
          ...(chunk.toolCalls
            ? {
                toolCalls: chunk.toolCalls.map((call) => ({
                  index: call.index,
                  ...(call.id !== undefined ? { id: call.id } : {}),
                  type: 'function' as const,
                  function: {
                    ...(call.name !== undefined ? { name: call.name } : {}),
                    ...(call.argumentsFragment !== undefined
                      ? { arguments: call.argumentsFragment }
                      : {}),
                  },
                })),
              }
            : {}),
        },
        finishReason: options.last ? 'stop' : null,
      },
    ],
  };
}

function createScriptedStreamChat(script: ScriptedProvider): typeof streamChatCompletion {
  return (options) => {
    script.models.push(options.model ?? '');
    script.messages.push([...options.messages]);
    script.offered.push(
      (options.tools ?? []).flatMap((tool) => ('function' in tool ? [tool.function.name] : [])),
    );
    return scriptedStream(script);
  };
}

async function* streamTurnChunks(
  turn: ScriptedProviderTurn,
  index: number,
  usage: AIUsageMetrics | null | undefined,
): AsyncGenerator<ChatStreamChunk> {
  const chunk = turn[index];
  if (!chunk) return;
  if (chunk.gate) await chunk.gate;
  if (chunk.error) {
    throw new OpenRouterRequestError(chunk.error.message, { status: chunk.error.status });
  }
  yield toStreamChunk(chunk, {
    ...(index === turn.length - 1 ? { usage } : {}),
    last: index === turn.length - 1,
  });
  yield* streamTurnChunks(turn, index + 1, usage);
}

async function* scriptedStream(script: ScriptedProvider): AsyncGenerator<ChatStreamChunk> {
  const turn = script.turns[script.cursor] ?? [];
  const usage = script.usage[script.cursor];
  script.cursor += 1;
  script.calls += 1;
  yield* streamTurnChunks(turn, 0, usage);
}

export type TestTool = {
  definition: CapabilityDefinition;
  execute: (input: {
    ownerUserId: string;
    input: unknown;
    idempotencyKey?: string;
  }) => Promise<Record<string, unknown> | null>;
};

export type FailurePoint = 'event-append' | 'snapshot-commit' | 'cancellation-commit';

class FailureController {
  private readonly pending = new Map<FailurePoint, { error: Error; after: number }>();

  inject(point: FailurePoint, message = `Injected ${point} failure`, after = 0): void {
    this.pending.set(point, { error: new Error(message), after });
  }

  consume(point: FailurePoint): void {
    const failure = this.pending.get(point);
    if (!failure) return;
    if (failure.after > 0) {
      failure.after -= 1;
      return;
    }
    this.pending.delete(point);
    throw failure.error;
  }
}

export type ChatRouteResult = {
  generationId: string;
  chatId: string | null;
  response: Response;
  events: GenerationEvent[];
  clientState: GenerationClientState;
  doneCount: number;
  durableEvents: GenerationEvent[];
  liveEvents: GenerationEvent[];
};

export type TestEvidenceManifest = {
  schemaVersion: 1;
  scenarioId: string;
  userId: string;
  chatId: string | null;
  correlation: { requestId: string; generationId: string };
  terminalState: string | null;
  durableSequence: number;
  durableEventTypes: string[];
  messageIds: { user: string[]; assistant: string[] };
  toolCallIds: string[];
  toolEffectCount: number;
  artifactPaths: string[];
  duplicateChecks: {
    userMessages: boolean;
    assistantMessages: boolean;
    toolCalls: boolean;
    terminalEvents: boolean;
  };
};

export type TestCleanupReceipt = { userId: string; remainingChats: number };

export type ChatGenerationInput = {
  generationId?: string;
  message: string;
  fileIds?: string[];
  responseLength?: 'brief' | 'standard' | 'deep';
  replyStyle?: 'partner' | 'friend' | 'straight';
  replyModel?: string;
  responseModality?: 'text' | 'audio';
  canShareLocation?: boolean;
};

function user(id: string): RpcUser {
  return {
    id,
    email: `${id}@chat-generation-harness.test`,
    name: 'Hominem Test User',
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function createToolRuntime(ownerUserId: string, tools: Map<string, TestTool>): ChatToolRuntime {
  return {
    getToolDefinition: (name) => tools.get(name)?.definition,
    callTool: async (_ownerUserId, name, input, context): Promise<McpToolResult> => {
      const tool = tools.get(name);
      if (!tool) throw new Error(`Unknown test tool: ${name}`);
      const output = await tool.execute({
        ownerUserId,
        input: tool.definition.inputSchema.parse(input),
        idempotencyKey: context?.idempotencyKey,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(output) }],
        structuredContent: output,
      };
    },
  };
}

async function parseSse(response: Response, generationId: string): Promise<ChatRouteResult> {
  const body = await response.text();
  const doneCount = body.split('\n').filter((line) => line === 'data: [DONE]').length;
  const events = body
    .split('\n')
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => parseGenerationWireEvent(JSON.parse(line.slice('data: '.length))));
  let clientState = createGenerationClientState(generationId);
  for (const event of events) clientState = reduceGenerationClientEvent(clientState, event);
  const accepted = events.find(
    (event) => event.sequence !== null && event.payload.type === 'generation.accepted',
  );
  return {
    generationId,
    chatId:
      accepted && 'chat' in accepted.payload && accepted.payload.chat
        ? accepted.payload.chat.id
        : null,
    response,
    events,
    clientState,
    doneCount,
    durableEvents: events.filter((event) => event.sequence !== null),
    liveEvents: events.filter((event) => event.sequence === null),
  };
}

export class ChatGenerationHarness {
  readonly userId: string;
  readonly tools = {
    add: (tool: TestTool, options: { dependsOn?: readonly string[] } = {}) => {
      this.testTools.set(tool.definition.name, tool);
      this.provider.plan = {
        ...(this.provider.plan ?? {
          capabilities: [],
          requiresLookup: false,
          steps: [],
          usage: null,
        }),
        capabilities: ['memory'],
        requiresLookup: true,
        tools: [
          ...(this.provider.plan?.tools ?? []),
          {
            type: 'function',
            function: {
              name: tool.definition.name,
              description: tool.definition.description,
              parameters: convertSchemaToJsonSchema(tool.definition.inputSchema),
            },
          } satisfies ChatFunctionTool,
        ],
        steps: [
          ...(this.provider.plan?.steps ?? []),
          {
            tool: tool.definition.name,
            purpose: tool.definition.description,
            dependsOn: [...(options.dependsOn ?? [])],
          },
        ],
      };
    },
  };
  readonly chat = {
    /** The unconsumed response, so a test can read events as they arrive. */
    startLive: (input: ChatGenerationInput & { title: string }) =>
      Promise.resolve(
        this.app.request('/api/chats/start-stream', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            generationId: input.generationId ?? randomUUID(),
            title: input.title,
            message: input.message,
            responseLength: input.responseLength,
          }),
        }),
      ),
    start: (input: ChatGenerationInput & { title: string }) =>
      this.request('/api/chats/start-stream', {
        generationId: input.generationId ?? randomUUID(),
        title: input.title,
        message: input.message,
        responseLength: input.responseLength,
        replyStyle: input.replyStyle,
        replyModel: input.replyModel,
        canShareLocation: input.canShareLocation,
      }),
    send: (chatId: string, input: ChatGenerationInput) =>
      this.request(`/api/chats/${chatId}/stream`, {
        generationId: input.generationId ?? randomUUID(),
        message: input.message,
        fileIds: input.fileIds ?? [],
        responseLength: input.responseLength,
        replyStyle: input.replyStyle,
        replyModel: input.replyModel,
        responseModality: input.responseModality,
      }),
    retry: (
      chatId: string,
      failedGenerationId: string,
      input: { generationId?: string; responseLength?: 'brief' | 'standard' | 'deep' },
    ) =>
      this.request(`/api/chats/${chatId}/generations/${failedGenerationId}/regenerate`, {
        generationId: input.generationId ?? randomUUID(),
        responseLength: input.responseLength,
      }),
    regenerate: (chatId: string, messageId: string, input: { generationId?: string }) =>
      this.request(`/api/chats/${chatId}/messages/${messageId}/regenerate`, {
        generationId: input.generationId ?? randomUUID(),
      }),
    respondToConfirmation: (
      chatId: string,
      messageId: string,
      toolCallId: string,
      input: {
        approved: boolean;
        location?: string;
        responseLength?: 'brief' | 'standard' | 'deep';
      },
    ) =>
      this.request(
        `/api/chats/${chatId}/messages/${messageId}/tool-calls/${toolCallId}/respond`,
        {
          approved: input.approved,
          location: input.location,
          responseLength: input.responseLength,
        },
        'POST',
        async () =>
          (
            await ChatRepository.getAwaitingGenerationRunForAssistantMessage(
              db,
              chatId,
              messageId,
              this.userId,
            )
          )?.id ?? null,
      ),
    replay: (chatId: string, generationId: string, afterSequence = 0) =>
      this.request(
        `/api/chats/${chatId}/generations/${generationId}/stream?afterSequence=${afterSequence}`,
        undefined,
        'GET',
      ),
    cancel: async (chatId: string, generationId: string) => {
      const response = await this.app.request(
        `/api/chats/${chatId}/generations/${generationId}/cancel`,
        { method: 'POST' },
      );
      return { response, run: await response.json() };
    },
  };

  readonly failures = {
    inject: (point: FailurePoint, message?: string, after?: number) =>
      this.failureController.inject(point, message, after),
  };

  private readonly testTools = new Map<string, TestTool>();
  private readonly failureController = new FailureController();
  private readonly app: Hono<AppContext>;

  private constructor(
    private readonly provider: ScriptedProvider,
    embeddingQueue: NonNullable<ChatGenerationDependencies['embeddingQueue']> = {
      add: async () => undefined,
    },
  ) {
    this.userId = randomUUID();
    const currentUser = user(this.userId);
    const failureHooks: ChatGenerationFailureHooks = {
      beforeEventAppend: () => this.failureController.consume('event-append'),
      beforeSnapshotCommit: () => this.failureController.consume('snapshot-commit'),
      beforeCancellationCommit: () => this.failureController.consume('cancellation-commit'),
    };
    const service = createChatGenerationService({
      streamChat: createScriptedStreamChat(provider),
      planChatTools: async () =>
        provider.plan ?? {
          capabilities: [],
          requiresLookup: false,
          tools: [],
          steps: [],
          usage: null,
        },
      toolRuntime: createToolRuntime(this.userId, this.testTools),
      failureHooks,
      embeddingQueue,
    });
    this.app = new Hono<AppContext>()
      .onError(apiErrorHandler)
      .use('*', async (c, next) => {
        c.set('auth', {
          user: currentUser,
          userId: this.userId,
          credential: 'session',
          scopes: [],
        });
        await next();
      })
      .route('/api/chats/start-stream', createChatStartGenerationRoute(service))
      .route('/api/chats/:id', createChatGenerationRoutes(service));
  }

  static async create(options: {
    provider: ScriptedProvider;
    embeddingQueue?: NonNullable<ChatGenerationDependencies['embeddingQueue']>;
  }): Promise<ChatGenerationHarness> {
    const test = new ChatGenerationHarness(options.provider, options.embeddingQueue);
    await authDb
      .insertInto('user')
      .values({
        id: test.userId,
        name: 'Hominem Test User',
        email: `${test.userId}@chat-generation-harness.test`,
      })
      .execute();
    await acquireGenerationEventListener();
    return test;
  }

  private async request(
    path: string,
    body?: Record<string, unknown>,
    method: 'GET' | 'POST' = 'POST',
    generationId?: string | (() => Promise<string | null>),
  ): Promise<ChatRouteResult> {
    const response = await this.app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const resolvedGenerationId =
      typeof body?.generationId === 'string'
        ? body.generationId
        : (path.match(/generations\/([^/]+)/)?.[1] ??
          (typeof generationId === 'function' ? await generationId() : generationId));
    if (!resolvedGenerationId) throw new Error(`Generation ID is required for ${path}`);
    return parseSse(response, resolvedGenerationId);
  }

  async inspect(generationId: string) {
    const run = await ChatRepository.getGenerationRunById(db, generationId, this.userId);
    return {
      run,
      events: await ChatGenerationRepository.listEvents(db, generationId, this.userId),
      messages: run ? await ChatRepository.getMessages(db, run.chatId) : [],
      toolEffects: run
        ? await ChatGenerationRepository.listToolEffects(db, {
            generationId,
            ownerUserId: this.userId,
          })
        : [],
      usage: await AIUsageEventRepository.getSummary(db, { userId: this.userId }),
    };
  }

  async evidence(
    generationId: string,
    options: { scenarioId: string; chatId?: string | null; artifactPaths?: string[] },
  ): Promise<TestEvidenceManifest> {
    const inspected = await this.inspect(generationId);
    const terminalTypes = new Set([
      'generation.committed',
      'generation.cancelled',
      'generation.failed',
    ]);
    const terminalEvents = inspected.events.filter((event) => terminalTypes.has(event.type));
    const userMessages = inspected.messages.filter((message) => message.role === 'user');
    const assistantMessages = inspected.messages.filter((message) => message.role === 'assistant');
    const toolCallIds = assistantMessages.flatMap(
      (message) => message.toolCalls?.map((call) => call.toolCallId) ?? [],
    );

    return {
      schemaVersion: 1,
      scenarioId: options.scenarioId,
      userId: this.userId,
      chatId: options.chatId ?? inspected.run?.chatId ?? null,
      correlation: { requestId: generationId, generationId },
      terminalState: inspected.run?.status ?? null,
      durableSequence: inspected.events.at(-1)?.sequence ?? 0,
      durableEventTypes: inspected.events.map((event) => event.type),
      messageIds: {
        user: userMessages.map((message) => message.id),
        assistant: assistantMessages.map((message) => message.id),
      },
      toolCallIds,
      toolEffectCount: inspected.toolEffects.length,
      artifactPaths: options.artifactPaths ?? [],
      duplicateChecks: {
        userMessages:
          new Set(userMessages.map((message) => message.id)).size === userMessages.length,
        assistantMessages:
          new Set(assistantMessages.map((message) => message.id)).size === assistantMessages.length,
        toolCalls: new Set(toolCallIds).size === toolCallIds.length,
        terminalEvents: terminalEvents.length <= 1,
      },
    };
  }

  async writeEvidence(
    generationId: string,
    options: { scenarioId: string; outputPath: string; chatId?: string | null },
  ): Promise<TestEvidenceManifest> {
    const manifest = await this.evidence(generationId, {
      scenarioId: options.scenarioId,
      chatId: options.chatId,
      artifactPaths: [options.outputPath],
    });
    await mkdir(dirname(options.outputPath), { recursive: true });
    await writeFile(options.outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return manifest;
  }

  async close(): Promise<TestCleanupReceipt> {
    await authDb.deleteFrom('user').where('id', '=', this.userId).execute();
    await releaseGenerationEventListener();
    return {
      userId: this.userId,
      remainingChats: (await ChatRepository.listForUser(db, this.userId)).chats.length,
    };
  }
}
