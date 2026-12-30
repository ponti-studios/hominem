import type {
  AIUsageMetrics,
  ChatFunctionTool,
  ChatMessages,
  ChatRequest,
  streamChatCompletion,
} from '@hominem/ai';
import type {
  Block,
  ChatMessageSnapshot,
  ChatSnapshot,
  GenerationHistoryEventPayload,
  GenerationInput,
  GenerationState,
} from '@hominem/chat';
import type { ChatMessageToolCallRecord } from '@hominem/db/chats';
import type { embeddingQueue } from '@hominem/queues';

import type { ChatToolPlan, planChatTools } from '../mcp/chat-tool-adapter';
import type { callTool, getToolDefinition } from '../mcp/tool-registry';

export type ChatToolRuntime = {
  callTool: typeof callTool;
  getToolDefinition: typeof getToolDefinition;
};

export type ChatGenerationFailureHooks = {
  beforeEventAppend?: (event: GenerationHistoryEventPayload) => void | Promise<void>;
  beforeSnapshotCommit?: () => void | Promise<void>;
  beforeCancellationCommit?: () => void | Promise<void>;
};

export interface GenerationEngineInput {
  /** The city the phone sent, for the location tool. */
  deviceLocation?: string;
  userId: string;
  isAdmin?: boolean;
  model: string;
  messages: ChatMessages[];
  tools: ChatFunctionTool[];
  toolPlan?: ChatToolPlan['steps'];
  maxTokens?: number;
  reasoning?: ChatRequest['reasoning'];
  maxIterations?: number;
  requiresToolCall?: boolean;
  requiresWebSearch?: boolean;
  toolRuntime?: ChatToolRuntime;
  // Test-only scripted chat stream (serves canned chunks).
  // Production never sets this: OpenRouter is the only supported provider,
  // so there is no model-factory seam — a second provider is an explicit
  // future task, not an option field.
  streamChat?: typeof streamChatCompletion;
  initialState?: GenerationState;
  initialInput?: GenerationInput;
}

export interface GenerationEngineResult {
  assistantText: string;
  reasoningText: string | null;
  toolCallRecords: ChatMessageToolCallRecord[];
  /** Cards built from this turn's tool results, to show under the reply. */
  blocks: Block[];
  usage: AIUsageMetrics | null;
  pendingToolCall: {
    toolCallId: string;
    toolName: string;
    args: Record<string, unknown>;
    preview: Record<string, unknown> | null;
  } | null;
}

export type ChatGenerationDependencies = {
  // Test-only; see GenerationEngineInput.streamChat.
  streamChat?: typeof streamChatCompletion;
  toolRuntime?: ChatToolRuntime;
  planChatTools?: typeof planChatTools;
  // Start the reply alongside tool planning; see speculative-reply.ts.
  speculativeReply?: boolean;
  failureHooks?: ChatGenerationFailureHooks;
  embeddingQueue?: {
    add: (...args: Parameters<typeof embeddingQueue.add>) => Promise<unknown>;
  };
};

type PreparedGeneration = {
  userId: string;
  isAdmin?: boolean;
  generationId: string;
  chatId: string;
  kind: 'send' | 'start';
  messages: ChatMessages[];
  tools: ChatFunctionTool[];
  model: string;
  reasoning?: ChatRequest['reasoning'];
  requiresToolCall?: boolean;
  requiresWebSearch?: boolean;
  toolPlan?: ChatToolPlan['steps'];
  maxTokens?: number;
  responseLength?: 'brief' | 'standard' | 'deep';
  replyStyle?: 'partner' | 'friend' | 'straight';
  replyModel?: string;
  responseModality?: 'text' | 'audio';
  targetAssistantMessageId?: string | null;
  userMessageId?: string | null;
  // Set by regenerate: the generation/message this one supersedes outright,
  // deleted once this one commits. See redoGeneration.
  staleGenerationId?: string | null;
  staleAssistantMessageId?: string | null;
  // The chat row, when the caller already fetched (or just created) it —
  // lets executeGeneration skip its own getOwnedOrThrow round trip. Falls
  // back to fetching by chatId/userId when omitted, so callers that only
  // have a chatId (e.g. a direct service.send() call) still work.
  chat?: ChatSnapshot;
  // Likewise the user message, when the caller just inserted it.
  userMessage?: ChatMessageSnapshot;
};

export type GenerationStartInput = Omit<PreparedGeneration, 'kind'> & {
  kind: 'send' | 'start';
  resume?: boolean;
  initialState?: GenerationState;
  initialInput?: GenerationInput;
  deviceLocation?: string;
  confirmation?: {
    messageId: string;
    toolCallId: string;
    approved: boolean;
  };
};

export type SendGenerationInput = Omit<GenerationStartInput, 'kind'> & { kind?: 'send' };
export type StartGenerationInput = Omit<GenerationStartInput, 'kind'> & { kind?: 'start' };

export type ReplayInput = {
  generationId: string;
  ownerUserId: string;
  afterSequence?: number;
  terminal?: boolean;
};

export type CancelInput = {
  chatId: string;
  generationId: string;
  ownerUserId: string;
};

export type GenerationLookupInput = {
  chatId: string;
  generationId: string;
  ownerUserId: string;
};

export type ConfirmationMessageInput = {
  userId: string;
  isAdmin?: boolean;
  chatId: string;
  messageId: string;
  toolCallId: string;
  approved: boolean;
  /** The city the phone sent for a location request. */
  location?: string;
  canShareLocation?: boolean;
  responseLength?: 'brief' | 'standard' | 'deep';
  replyStyle?: 'partner' | 'friend' | 'straight';
  replyModel?: string;
};

export type SendMessageInput = {
  userId: string;
  isAdmin?: boolean;
  generationId: string;
  chatId: string;
  message: string;
  fileIds: string[];
  responseLength?: 'brief' | 'standard' | 'deep';
  replyStyle?: 'partner' | 'friend' | 'straight';
  replyModel?: string;
  responseModality?: 'text' | 'audio';
  canShareLocation?: boolean;
};

export type StartMessageInput = Omit<SendMessageInput, 'chatId'> & { title: string };

// Redo the most recent attempt at a turn — whether it committed a reply
// worth replacing (messageId) or failed before producing one
// (failedGenerationId). Both are the same operation: rerun the same history
// and supersede the attempt being redone.
type RegenerateInputBase = {
  userId: string;
  isAdmin?: boolean;
  generationId: string;
  chatId: string;
  responseLength?: 'brief' | 'standard' | 'deep';
  replyStyle?: 'partner' | 'friend' | 'straight';
  replyModel?: string;
  canShareLocation?: boolean;
};

export type RegenerateInput =
  | (RegenerateInputBase & { messageId: string })
  | (RegenerateInputBase & { failedGenerationId: string });
