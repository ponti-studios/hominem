import type { ChatGenerationStage } from '~/services/chat/chat-generation';

type WatchConversationState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'ERROR';
type WatchProcessingPhase =
  | 'idle'
  | 'stopping'
  | 'transcribing'
  | 'thinking'
  | 'responding'
  | 'synthesizing'
  | 'playing';
type WatchPhoneLinkState = 'CONNECTED' | 'CONNECTING' | 'WAITING' | 'FAILED' | 'UNAVAILABLE';
type WatchDeliveryState = 'NONE' | 'QUEUED' | 'TRANSFERRING' | 'RECEIVED' | 'FAILED';
type WatchErrorKind = 'MICROPHONE' | 'DELIVERY' | 'PHONE_COMMAND' | 'PROCESSING';

export interface WatchConversationSummary {
  id: string;
  title: string;
  updatedAt?: number;
}

export interface WatchStatusPayload {
  conversationState: WatchConversationState;
  processingPhase: WatchProcessingPhase;
  phoneLinkState: WatchPhoneLinkState;
  deliveryState: WatchDeliveryState;
  revision: number;
  errorKind?: WatchErrorKind;
  errorMessage?: string;
  playbackPaused?: boolean;
  offline?: boolean;
  queuedTurns?: number;
  conversation?: { id: string; title: string };
  conversations?: { id: string; title: string; updatedAt?: number }[];
}

export interface WatchStatusInput {
  activeConversation: WatchConversationSummary | null;
  recentConversations: WatchConversationSummary[];
  generation: {
    chatId: string;
    stage: ChatGenerationStage;
    error?: string;
  } | null;
  isPhoneRecording: boolean;
  playback: {
    activeMessageId: string | null;
    playing: boolean;
    paused?: boolean;
  };
  isOnline: boolean;
  processingError?: string | null;
  /** A Watch recording the phone is transcribing or waiting to send. */
  watchPhase?: 'transcribing' | 'thinking' | null;
  now: number;
}

const WATCH_CONVERSATION_LIMIT = 8;

function recentConversationPayload(
  activeConversation: WatchConversationSummary | null,
  recentConversations: WatchConversationSummary[],
): { id: string; title: string; updatedAt?: number }[] {
  const byId = new Map<string, WatchConversationSummary>();
  for (const conversation of recentConversations) {
    byId.set(conversation.id, conversation);
  }
  if (activeConversation) {
    byId.set(activeConversation.id, {
      ...byId.get(activeConversation.id),
      ...activeConversation,
    });
  }
  return [...byId.values()]
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, WATCH_CONVERSATION_LIMIT)
    .map((conversation) => ({
      id: conversation.id,
      title: conversation.title,
      ...(conversation.updatedAt !== undefined ? { updatedAt: conversation.updatedAt } : {}),
    }));
}

function generationPhase(stage: ChatGenerationStage): WatchProcessingPhase {
  switch (stage) {
    case 'preparing':
      return 'thinking';
    case 'stopping':
      return 'stopping';
    case 'running':
    case 'awaiting_confirmation':
      return 'responding';
    case 'cancelled':
    case 'committed':
    case 'failed':
      return 'idle';
  }
}

export function buildWatchStatus(input: WatchStatusInput): WatchStatusPayload {
  const base: WatchStatusPayload = {
    conversationState: 'IDLE',
    processingPhase: 'idle',
    phoneLinkState: 'CONNECTING',
    deliveryState: 'NONE',
    revision: input.now,
  };

  if (input.processingError && !input.generation) {
    return {
      ...base,
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
      errorMessage: input.processingError,
      ...(!input.isOnline ? { offline: true } : {}),
    };
  }

  const playbackActive =
    input.playback.activeMessageId !== null &&
    (input.playback.playing || input.playback.paused === true);
  if (playbackActive) {
    return {
      ...base,
      conversationState: 'SPEAKING',
      processingPhase: 'playing',
      ...(input.playback.paused ? { playbackPaused: true } : {}),
      ...(!input.isOnline ? { offline: true } : {}),
    };
  }

  if (input.isPhoneRecording) {
    return {
      ...base,
      conversationState: 'LISTENING',
      ...(!input.isOnline ? { offline: true } : {}),
    };
  }

  if (input.watchPhase) {
    return {
      ...base,
      conversationState: 'THINKING',
      processingPhase: input.watchPhase,
      ...(!input.isOnline ? { offline: true } : {}),
    };
  }

  if (input.generation) {
    if (input.generation.stage === 'failed') {
      return {
        ...base,
        conversationState: 'ERROR',
        errorKind: 'PROCESSING',
        errorMessage: input.generation.error ?? 'That turn didn’t finish · tap to try again',
        ...(!input.isOnline ? { offline: true } : {}),
      };
    }
    if (input.generation.stage !== 'cancelled' && input.generation.stage !== 'committed') {
      return {
        ...base,
        conversationState: 'THINKING',
        processingPhase: generationPhase(input.generation.stage),
        ...(!input.isOnline ? { offline: true } : {}),
      };
    }
  }

  const status: WatchStatusPayload = {
    ...base,
    ...(!input.isOnline ? { offline: true } : {}),
  };
  if (input.activeConversation) {
    const conversations = recentConversationPayload(
      input.activeConversation,
      input.recentConversations,
    );
    status.conversation = {
      id: input.activeConversation.id,
      title: input.activeConversation.title,
    };
    if (conversations.length > 0) {
      status.conversations = conversations;
    }
  }
  return status;
}
