import type { GenerationClientInputEvent } from '@hominem/chat/client';
import type { QueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';

import type { ChatMessageItem } from '~/components/chat';
import {
  hasStreamedSpeech,
  playAudioReply,
  playSpeechChunk,
  restartSpeechForGeneration,
  stopSpeechForGeneration,
} from '~/components/media/audio-playback.service';
import { chatKeys, inboxKeys } from '~/services/notes/query-keys';
import { syncAfterChatTasks } from '~/services/tasks/sync-chat-tasks';
import { markVoiceTiming } from '~/services/voice-timing';

import type { ChatGenerationState } from './chat-generation';
import {
  acceptLiveUserMessage,
  dropLiveReply,
  finishLiveReply,
  getLiveChat,
  startLiveReply,
  streamingIdFor,
} from './live-turn-store';
import { appendStreamingMessageText, clearStreamingMessageText } from './streaming-text-store';
import { toMessageOutput } from './use-chat-messages';

export function invalidateChatQueries(queryClient: QueryClient, chatId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: chatKeys.activeChat(chatId) }),
    queryClient.invalidateQueries({ queryKey: chatKeys.messages(chatId) }),
    queryClient.invalidateQueries({ queryKey: chatKeys.cost(chatId) }),
    queryClient.invalidateQueries({ queryKey: chatKeys.list }),
  ]);
}

export function getCachedMessageIds(queryClient: QueryClient, chatId: string) {
  return (queryClient.getQueryData<ChatMessageItem[]>(chatKeys.messages(chatId)) ?? []).map(
    (item) => item.id,
  );
}

function upsertMessage(
  queryClient: QueryClient,
  chatId: string,
  message: ChatMessageItem,
  removeId?: string,
) {
  queryClient.setQueryData<ChatMessageItem[]>(chatKeys.messages(chatId), (messages = []) => {
    const rest = messages.filter((item) => item.id !== message.id && item.id !== removeId);
    return [...rest, message];
  });
}

function appendStreamingText({
  queryClient,
  chatId,
  generationId,
  text,
}: {
  queryClient: QueryClient;
  chatId: string;
  generationId: string;
  text: string;
}) {
  if (committedGenerations.has(generationId)) {
    return;
  }
  appendStreamingMessageText(streamingIdFor(generationId), text);
  startLiveReply(chatId, generationId, () => getCachedMessageIds(queryClient, chatId));
}

function triggerAssistantCompletionHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

const committedGenerations = new Set<string>();

export function resetChatCacheState() {
  committedGenerations.clear();
}

export function playCommittedReplyAudio(
  message: Parameters<typeof toMessageOutput>[0],
  generationId: string,
) {
  const committed = toMessageOutput(message);
  if (committed?.audio?.url && !hasStreamedSpeech(generationId)) {
    playAudioReply(committed.id, committed.audio.url, true);
  }
}

export function applyGenerationCommitted({
  queryClient,
  chatId,
  generationId,
  message,
  targetMessageId,
}: {
  queryClient: QueryClient;
  chatId: string;
  generationId: string;
  message: Parameters<typeof toMessageOutput>[0];
  targetMessageId?: string;
}) {
  if (committedGenerations.has(generationId)) {
    return toMessageOutput(message);
  }
  committedGenerations.add(generationId);
  const committed = toMessageOutput(message);
  if (committed) {
    upsertMessage(queryClient, chatId, committed, targetMessageId);
    finishLiveReply(chatId, generationId, committed);
    clearStreamingMessageText(streamingIdFor(generationId));
    if (committed.audio?.url && !hasStreamedSpeech(generationId)) {
      playAudioReply(committed.id, committed.audio.url, true);
    }
  }
  triggerAssistantCompletionHaptic();
  syncAfterChatTasks(committed?.toolCalls);
  void queryClient.invalidateQueries({ queryKey: inboxKeys.pages() });
  void invalidateChatQueries(queryClient, chatId);
  return committed;
}

export function handleChatGenerationEvent({
  queryClient,
  chatId,
  generation,
  event,
}: {
  queryClient: QueryClient;
  chatId: string;
  generation: ChatGenerationState;
  event: GenerationClientInputEvent;
}): void {
  if (!('payload' in event)) {
    return;
  }
  if (event.payload.type === 'speech-chunk') {
    playSpeechChunk({ generationId: event.generationId, chatId, ...event.payload });
    return;
  }
  if (event.type === 'generation.retry_scheduled') {
    restartSpeechForGeneration(event.generationId);
  }
  if (event.payload.type === 'text-delta') {
    markVoiceTiming('first-words');
    appendStreamingText({
      queryClient,
      chatId,
      generationId: event.generationId,
      text: event.payload.text,
    });
    return;
  }
  if (event.type === 'generation.committed') {
    markVoiceTiming('reply-committed');
    playCommittedReplyAudio(event.payload.message, event.generationId);
    const { generationId } = event;
    applyGenerationCommitted({
      queryClient,
      chatId,
      generationId,
      message: event.payload.message,
      targetMessageId: generation.targetMessageId,
    });
    return;
  }
  if (event.type === 'generation.cancelled' || event.type === 'generation.failed') {
    stopSpeechForGeneration(
      event.generationId,
      event.type === 'generation.cancelled' ? 'cancelled' : 'failed',
    );
    clearStreamingMessageText(streamingIdFor(event.generationId));
    dropLiveReply(chatId, event.generationId);
  }
  if (event.type === 'generation.accepted' && event.payload.userMessage) {
    const accepted = toMessageOutput(event.payload.userMessage);
    if (accepted) {
      acceptLiveUserMessage(chatId, event.generationId, accepted);
      upsertMessage(queryClient, chatId, accepted, generation.userMessageId);
    }
  }
  if (event.type === 'confirmation.required') {
    const { generationId } = event;
    void invalidateChatQueries(queryClient, chatId).then(() => {
      const knownIds = getLiveChat(chatId).turn?.knownIds;
      const items = queryClient.getQueryData<ChatMessageItem[]>(chatKeys.messages(chatId)) ?? [];
      const candidates = items.filter(
        (item) => item.role === 'assistant' && !knownIds?.has(item.id),
      );
      const adopted = candidates[candidates.length - 1];
      clearStreamingMessageText(streamingIdFor(generationId));
      dropLiveReply(chatId, generationId, adopted?.id);
    });
    return;
  }
  if (
    event.type === 'confirmation.approved' ||
    event.type === 'confirmation.rejected' ||
    event.type === 'generation.cancelled' ||
    event.type === 'generation.failed'
  ) {
    void invalidateChatQueries(queryClient, chatId);
  }
}
