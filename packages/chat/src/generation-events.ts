import type { ChatGenerationKind } from './generation-machine';
import type { ChatMessageSnapshot } from './generation-schemas';

export type GenerationJsonValue =
  | string
  | number
  | boolean
  | null
  | readonly GenerationJsonValue[]
  | { readonly [key: string]: GenerationJsonValue };

export type GenerationRequestContext = {
  readonly [key: string]: GenerationJsonValue;
};

export type GenerationStartContext = {
  chatId: string;
  kind: ChatGenerationKind;
  userMessageId: string | null;
  targetAssistantMessageId: string | null;
  requestContext: GenerationRequestContext;
};

export type GenerationTurn = {
  turnId: string;
  iteration: number;
};

export type GenerationRetryMetadata = GenerationTurn & {
  operation: 'provider' | 'tool';
  attempt: number;
  maxAttempts: number;
  retryAt: string;
  errorCategory: string;
};

export type GenerationCheckpoint = GenerationTurn & {
  assistantMessage: ChatMessageSnapshot;
  pendingToolCallIds: readonly string[];
};

export type GenerationTerminalMetadata = GenerationTurn & {
  assistantMessage?: ChatMessageSnapshot;
  errorCategory?: string;
  errorMessage?: string;
  cancelledAt?: string;
};
