import { isAIUsageMetrics, type AIUsageMetrics } from '@hominem/ai';
import {
  blockSchema,
  chatMessageJsonObjectSchema,
  chatMessageSnapshotSchema,
  type Block,
  type ChatMessageJsonObject,
  type GenerationDeltaEventPayload,
  type GenerationEffectStore,
  type GenerationHistoryEventPayload,
  type GenerationToolCall,
  type ToolResult,
} from '@hominem/chat';
import type { GenerationRunnerOptions } from '@hominem/chat/server';
import {
  createGenerationRunner,
  parseArguments as parseStrictArguments,
  parseArgumentsLenient,
} from '@hominem/chat/server';
import type { ChatGenerationEventRecord, ChatMessageToolCallRecord } from '@hominem/db/chats';
import { logger } from '@hominem/telemetry';
import { z, ZodError } from 'zod';

import { callTool, getToolDefinition } from '../mcp/tool-registry';
import { OpenRouterChatModel } from './chat-generation-provider';
import type {
  ChatToolRuntime,
  GenerationEngineInput,
  GenerationEngineResult,
} from './chat-generation-types';
import { createReplyLimit } from './chat-reply-limit';
import { withLocationRuntime } from './location-tool';
import { createToolGate } from './tool-gate';

// Re-exported from @hominem/chat so existing callers (and tests) keep working.
export { ToolInputError } from '@hominem/chat/server';

const generationRunner = createGenerationRunner<ChatGenerationEventRecord>();

/**
 * Boundary events that execute persists itself.
 *
 * Rule: if execute is the one true writer for a transition, the runner's persist
 * funnel must ignore the machine's duplicate copy. Otherwise the same event gets
 * written twice.
 *
 * Current execute-owned transitions:
 * - generation.started + generation.phase_changed (running): written together as a
 *   startup burst before the first provider turn opens
 * - generation.phase_changed (saving): written immediately before commitGeneration
 *   begins, not inside that transaction
 * - generation.committed: written in the same transaction as the message snapshot
 * - generation.failed: written from the catch path in its own transaction
 * - generation.phase_changed (cancel_requested) + generation.cancelled: Stop is
 *   written by chat-generation-lifecycle.ts, which closes the run. Anything the
 *   engine appended after that would be rejected
 */
const EXECUTE_OWNED_EVENT_TYPES = [
  'generation.started',
  'generation.committed',
  'generation.cancelled',
  'generation.failed',
] as const;

/**
 * Returns true when execute is the source of truth for the event.
 *
 * The machine may emit a copy during normal lifecycle transitions, but execute is
 * responsible for persisting the canonical boundary event.
 */
export function isExecuteOwnedEvent(event: { type: string; phase?: string }): boolean {
  if (EXECUTE_OWNED_EVENT_TYPES.some((type) => type === event.type)) return true;

  return (
    event.type === 'generation.phase_changed' &&
    (event.phase === 'running' || event.phase === 'saving' || event.phase === 'cancel_requested')
  );
}

const parseArguments = parseStrictArguments;

function toToolRecord(
  call: GenerationToolCall,
  result?: ToolResult,
  preview?: ChatMessageJsonObject | null,
): ChatMessageToolCallRecord {
  let args: ChatMessageJsonObject = {};
  try {
    args = parseArgumentsLenient(call);
  } catch {
    // parseArgumentsLenient never throws; kept for symmetry with the strict path.
  }
  return {
    toolName: call.name,
    type: 'tool-call',
    toolCallId: call.id,
    args,
    ...(!result && preview ? { preview } : {}),
    confirmationStatus: result ? undefined : 'pending',
    executionStatus: result ? (result.error ? 'failed' : 'completed') : 'pending',
  };
}

function addUsage(
  totals: AIUsageMetrics | null,
  next: AIUsageMetrics | null,
): AIUsageMetrics | null {
  if (!next) return totals;
  if (!totals) return next;
  return {
    ...next,
    promptTokens: totals.promptTokens + next.promptTokens,
    outputTokens: totals.outputTokens + next.outputTokens,
    totalTokens: totals.totalTokens + next.totalTokens,
    costUsd:
      totals.costUsd !== null || next.costUsd !== null
        ? (totals.costUsd ?? 0) + (next.costUsd ?? 0)
        : null,
  };
}

const MAX_REPLY_BLOCKS = 3;

function blockKey(block: Block): string | null {
  // A read and a later write can both draw the same list; the later one is the current state.
  if (block.type === 'list' && block.data.rows.length > 0) {
    return `list:${block.data.title}:${block.data.rows[0].id}`;
  }
  return null;
}

/** A later tool call in the same reply supersedes an earlier card for the same list. */
function dedupeBlocks(blocks: readonly Block[]): Block[] {
  const indexes = new Map<string, number>();
  const result: Block[] = [];
  for (const block of blocks) {
    if (block.type === 'list' && block.data.rows.length === 0) {
      let previousKey: string | undefined;
      let previousIndex: number | undefined;
      for (const [key, index] of indexes) {
        const candidate = result[index];
        if (candidate?.type === 'list' && candidate.data.title === block.data.title) {
          previousKey = key;
          previousIndex = index;
        }
      }
      if (previousKey !== undefined && previousIndex !== undefined) {
        indexes.delete(previousKey);
        result[previousIndex] = block;
        continue;
      }
      result.push(block);
      continue;
    }
    const key = blockKey(block);
    if (key === null) {
      result.push(block);
      continue;
    }
    const existing = indexes.get(key);
    if (existing === undefined) {
      indexes.set(key, result.length);
      result.push(block);
    } else {
      result[existing] = block;
    }
  }
  return result;
}

// Only chat draws cards, so only chat tells the model one will be there.
const CARD_NOTE =
  'A card under your reply shows every item and amount here. Do not mention this note or the card.';

// A card is extra: a result its builder can't read costs the card, never the reply.
function buildBlock(
  definition: ReturnType<ChatToolRuntime['getToolDefinition']>,
  call: GenerationToolCall,
  result: ToolResult,
): Block[] {
  if (!definition?.block || result.error) return [];
  try {
    const draft = definition.block(JSON.parse(result.content));
    if (!draft) return [];
    return [blockSchema.parse({ ...draft, id: call.id, source: { toolCallId: call.id } })];
  } catch (error) {
    logger.warn('chat_generation_block_failed', {
      toolName: call.name,
      errorClass: error instanceof Error ? error.name : 'unknown',
    });
    return [];
  }
}

// The note on a result is the promise of a card, so the reply carries exactly the noted ones.
function hasCardNote(result: ToolResult): boolean {
  if (result.error) return false;
  try {
    return z.object({ shownToUser: z.string() }).safeParse(JSON.parse(result.content)).success;
  } catch {
    return false;
  }
}

export async function executeGenerationTurn(
  input: GenerationEngineInput & {
    generationId: string;
    chatId: string;
    generationKind?: 'send' | 'start' | 'regenerate';
    userMessageId?: string | null;
    targetAssistantMessageId?: string | null;
    effectStore?: GenerationEffectStore;
    eventStore?: {
      append: (input: {
        event: GenerationHistoryEventPayload;
        idempotencyKey: string;
      }) => Promise<ChatGenerationEventRecord | null>;
    };
    durableEvents?: { accept: (event: ChatGenerationEventRecord) => Promise<void> | void };
    liveEvents?: { accept: (event: GenerationDeltaEventPayload) => Promise<void> | void };
    cancellation?: { isRequested: () => boolean | Promise<boolean> };
    // Overrides the interpreter's default per-command timeouts. Production
    // callers should leave this unset; it exists so tests can make a hung
    // port fail fast instead of waiting out the real defaults.
    effectTimeoutsMs?: GenerationRunnerOptions['effectTimeoutsMs'];
  },
): Promise<GenerationEngineResult> {
  let usage: AIUsageMetrics | null = null;
  // The calls promised a card so far, including ones from before an approval or a retry.
  const carded = new Set<string>();
  const replyLimit = createReplyLimit(input.initialState?.assistantText);
  const promiseCard = (callId: string) => {
    carded.add(callId);
    replyLimit.arm();
  };
  const countCard = (result: ToolResult) => {
    if (hasCardNote(result)) promiseCard(result.callId);
  };
  input.initialState?.completedToolResults.forEach(countCard);
  const runtime = withLocationRuntime(
    input.toolRuntime ?? { callTool, getToolDefinition },
    input.deviceLocation,
  );
  const gate = createToolGate({
    getToolDefinition: runtime.getToolDefinition,
    toolPlan: input.toolPlan,
    initialState: input.initialState,
    initialInput: input.initialInput,
  });
  const modelOptions = {
    model: input.model,
    messages: input.messages,
    tools: input.tools,
    maxTokens: input.maxTokens,
    reasoning: input.reasoning,
    requiresToolCall: input.initialState ? false : input.requiresToolCall,
    requiresConfirmation: gate.needsApproval,
    // A tool whose lookup has not run is not offered, so the model cannot call it with a
    // made-up id.
    isToolAvailable: gate.isOffered,
    onUsage: (next: AIUsageMetrics | null) => {
      usage = addUsage(usage, next);
    },
  };
  // OpenRouter is the only supported provider: the model is always built
  // here, never via a factory. Test-only scripting arrives one layer down
  // as input.streamChat (canned chunks through the real model
  // class), so the provider closure below only ever returns this instance —
  // the runner forwards onUsage untouched and usage is accumulated exactly
  // once, here. (The runner used to wrap onUsage with its own generic usage
  // accumulator plus a completion-recording hook for the deferred Redis
  // context-window cache; both were deleted along with that cache — see
  // the context-window placeholder task.)
  const model = new OpenRouterChatModel({
    ...modelOptions,
    ...(input.streamChat ? { streamChat: input.streamChat } : {}),
  });

  // The model is prebuilt with the engine's own onUsage accumulator above,
  // so the closure intentionally ignores the runner's model input.
  const operation: GenerationRunnerOptions<ChatGenerationEventRecord> = {
    provider: () => model,
    effectTimeoutsMs: input.effectTimeoutsMs,
    tools: {
      getDefinition: (toolName) => {
        const definition = runtime.getToolDefinition(toolName);
        return definition
          ? {
              requiresConfirmation: definition.requiresConfirmation,
              preview: async (call, context) => {
                try {
                  const value = definition.preview
                    ? await definition.preview(context.userId, parseArguments(call))
                    : null;
                  return {
                    callId: call.id,
                    toolName: call.name,
                    content: JSON.stringify(value),
                    error: false,
                  };
                } catch {
                  return {
                    callId: call.id,
                    toolName: call.name,
                    content: JSON.stringify({ error: 'Tool preview failed' }),
                    error: true,
                  };
                }
              },
            }
          : undefined;
      },
      execute: async ({ call, context: toolContext }) => {
        const refusal = gate.refusal(call);
        if (refusal) {
          return {
            callId: call.id,
            toolName: call.name,
            content: JSON.stringify(refusal),
            error: true,
          };
        }
        const idempotencyKey = toolContext.idempotencyKey;
        try {
          const value = await runtime.callTool(input.userId, call.name, parseArguments(call), {
            idempotencyKey,
            isAdmin: input.isAdmin,
          });
          // content[0] is always the JSON text block — resource_link blocks
          // (if any) are always appended after it, never first.
          const firstBlock = value.content[0];
          const result: ToolResult = {
            callId: call.id,
            toolName: call.name,
            content: firstBlock?.type === 'text' ? firstBlock.text : 'null',
            error: false,
          };
          // Checked and counted with nothing awaited between, so parallel calls can't overshoot.
          if (
            buildBlock(runtime.getToolDefinition(call.name), call, result).length > 0 &&
            carded.size < MAX_REPLY_BLOCKS
          ) {
            result.content = JSON.stringify({ ...value.structuredContent, shownToUser: CARD_NOTE });
            promiseCard(call.id);
          }
          gate.completed(call.name);
          return result;
        } catch (error) {
          // The model's own bad arguments: it gets the paths and messages (never values) so it
          // can correct the call. Telemetry gets a bounded category and the tool name, never
          // the error text (see packages/telemetry/src/node.ts).
          const issues = error instanceof ZodError ? error.issues : null;
          logger.warn('chat_generation_tool_call_failed', {
            toolName: call.name,
            category: issues ? 'invalid_arguments' : 'tool_error',
            errorClass: error instanceof Error ? error.name : 'unknown',
          });
          const result: ToolResult = {
            callId: call.id,
            toolName: call.name,
            content: JSON.stringify(
              issues
                ? {
                    error: 'Invalid arguments',
                    issues: issues.map((issue) => ({
                      path: issue.path.join('.'),
                      message: issue.message,
                    })),
                  }
                : { error: 'Tool call failed' },
            ),
            error: true,
          };
          return result;
        }
      },
    },
    store: {
      appendEvent: async ({ event, idempotencyKey }) => {
        if (event.type === 'generation.retry_scheduled') replyLimit.restart();
        if (isExecuteOwnedEvent(event)) return null;
        const record = await input.eventStore?.append({ event, idempotencyKey });
        if (record) await input.durableEvents?.accept(record);
        return record ?? null;
      },
      getEffect: async ({ generationId, idempotencyKey, toolName }) => {
        const saved =
          (await input.effectStore?.get({ generationId, idempotencyKey, toolName })) ?? null;
        if (saved) countCard(saved);
        return saved;
      },
      saveEffect: async ({ generationId, idempotencyKey, toolName, result }) =>
        input.effectStore
          ? input.effectStore.save({ generationId, idempotencyKey, toolName, result })
          : result,
      saveGeneration: async (state) =>
        chatMessageSnapshotSchema.parse({
          id: `${input.generationId}:assistant`,
          chatId: input.chatId,
          userId: input.userId,
          role: 'assistant',
          content: replyLimit.apply(state.state.assistantText),
          files: null,
          toolCalls: null,
          reasoning: state.state.reasoningText || null,
          parentMessageId: input.targetAssistantMessageId ?? null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
      stopGeneration: async () => undefined,
    },
    emit: async (event) => {
      if (event.type !== 'text-delta') {
        await input.liveEvents?.accept(event);
        return;
      }
      const text = replyLimit.push(event.text);
      if (text) await input.liveEvents?.accept({ ...event, text });
    },
    isCancelled: () => input.cancellation?.isRequested?.() ?? false,
  };

  const result = await generationRunner.generate(
    {
      generationId: input.generationId,
      chatId: input.chatId,
      userId: input.userId,
      model: {
        model: input.model,
        messages: input.messages,
        tools: input.tools,
        maxTokens: input.maxTokens,
        reasoning: input.reasoning,
        requiresToolCall: input.initialState ? false : input.requiresToolCall,
        requiresWebSearch: input.initialState ? false : input.requiresWebSearch,
        onUsage: (next) => {
          if (next === null || isAIUsageMetrics(next)) modelOptions.onUsage?.(next);
        },
      },
      startContext: {
        chatId: input.chatId,
        kind: input.generationKind ?? 'send',
        userMessageId: input.userMessageId ?? null,
        targetAssistantMessageId: input.targetAssistantMessageId ?? null,
        requestContext: {},
      },
      initialState: input.initialState,
      initialInput: input.initialInput,
      targetAssistantMessageId: input.targetAssistantMessageId,
    },
    operation,
  );
  const state = result.state;
  if (state.phase === 'failed') throw new Error(state.lastError ?? 'Generation failed');

  const pending = state.pendingConfirmation;
  const parsedPendingPreview = result.pendingPreview
    ? JSON.parse(result.pendingPreview.content)
    : null;
  const pendingPreview =
    parsedPendingPreview === null ? null : chatMessageJsonObjectSchema.parse(parsedPendingPreview);
  const resultFor = (call: GenerationToolCall) =>
    result.toolResults.get(call.id) ??
    state.completedToolResults.find((completed) => completed.callId === call.id);
  return {
    assistantText: replyLimit.apply(state.assistantText),
    reasoningText: state.reasoningText || null,
    // A call the model asked for that never ran (one queued behind an approval) is left out: a
    // record without a result reads as waiting for the user.
    toolCallRecords: state.toolCalls.flatMap((call) => {
      const toolResult = resultFor(call);
      if (!toolResult && call.id !== pending?.id) return [];
      return [toToolRecord(call, toolResult, call.id === pending?.id ? pendingPreview : undefined)];
    }),
    blocks: dedupeBlocks(
      state.toolCalls.flatMap((call) => {
        const toolResult = resultFor(call);
        return toolResult && hasCardNote(toolResult)
          ? buildBlock(runtime.getToolDefinition(call.name), call, toolResult)
          : [];
      }),
    ).slice(0, MAX_REPLY_BLOCKS),
    usage,
    pendingToolCall: pending
      ? {
          toolCallId: pending.id,
          toolName: pending.name,
          args: parseArgumentsLenient(pending),
          preview: pendingPreview,
        }
      : null,
  };
}
