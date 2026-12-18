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

export const PACE_DELAY_SCALE = 3;
const PACE_FIRST_TICK_MS = 42;
const PACE_MEDIUM_BACKLOG_CHARS = 48;
const PACE_LARGE_BACKLOG_CHARS = 120;
const PACE_VARIATION_MS = [0, 9, 17, 5, 13] as const;

type PacedText = {
  queue: string;
  frame: number | null;
  dueAt: number;
  onDrain: (() => void)[];
  finalized: boolean;
  tick: number;
  flush: () => void;
};

const pacedByGeneration = new Map<string, PacedText>();

function wordsPerChunk(queue: string) {
  if (queue.length >= PACE_LARGE_BACKLOG_CHARS) {
    return 3;
  }
  if (queue.length >= PACE_MEDIUM_BACKLOG_CHARS) {
    return 2;
  }
  return 1;
}

function isPunctuationBoundary(word: string) {
  return /[.!?,;:。！？，；：、]$/.test(word);
}

const CJK_CHAR = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;

function takeWordChunk(queue: string, maxWords: number, finalized: boolean): string | null {
  let cursor = 0;
  let words = 0;

  while (cursor < queue.length) {
    while (cursor < queue.length && /\s/.test(queue[cursor]!)) {
      cursor += 1;
    }
    if (cursor >= queue.length) {
      return finalized ? queue : null;
    }

    const wordStart = cursor;
    if (CJK_CHAR.test(queue[cursor]!)) {
      cursor += 1;
    } else {
      while (
        cursor < queue.length &&
        !/\s/.test(queue[cursor]!) &&
        !CJK_CHAR.test(queue[cursor]!)
      ) {
        cursor += 1;
      }
    }
    const word = queue.slice(wordStart, cursor);
    const hasWordBoundary = cursor < queue.length || CJK_CHAR.test(word);
    words += 1;

    if (words >= maxWords || isPunctuationBoundary(word)) {
      if (!hasWordBoundary && !finalized && !isPunctuationBoundary(word)) {
        return null;
      }
      while (cursor < queue.length && /\s/.test(queue[cursor]!)) {
        cursor += 1;
      }
      return queue.slice(0, cursor);
    }
  }

  return finalized && queue ? queue : null;
}

function nextPaceDelay(text: string, tick: number) {
  const words = text.trim().split(/\s+/).length;
  const base = words >= 3 ? 56 : words === 2 ? 48 : 40;
  const variation = PACE_VARIATION_MS[tick % PACE_VARIATION_MS.length]!;
  const end = text.trimEnd();
  const punctuationPause = /[.!?]["'’”)}\]]*$/.test(end)
    ? 140
    : /[,;:]["'’”)}\]]*$/.test(end)
      ? 55
      : 0;
  return (base + variation + punctuationPause) * PACE_DELAY_SCALE;
}

function paceStreamingText({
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
  if (!text) {
    return;
  }
  let paced = pacedByGeneration.get(generationId);
  if (!paced) {
    const created: PacedText = {
      queue: '',
      frame: null,
      dueAt: performance.now() + PACE_FIRST_TICK_MS,
      onDrain: [],
      finalized: false,
      tick: 0,
      flush: () => {
        created.frame = null;
        const now = performance.now();
        if (now < created.dueAt) {
          created.frame = requestAnimationFrame(created.flush);
          return;
        }
        const chunk = takeWordChunk(created.queue, wordsPerChunk(created.queue), created.finalized);

        if (!chunk && created.queue && !created.finalized) {
          created.dueAt = now + PACE_FIRST_TICK_MS;
          created.frame = requestAnimationFrame(created.flush);
          return;
        }

        if (chunk) {
          created.queue = created.queue.slice(chunk.length);
          appendStreamingText({ queryClient, chatId, generationId, text: chunk });
        }

        if (created.queue) {
          created.tick += 1;
          created.dueAt = Math.max(created.dueAt + nextPaceDelay(chunk ?? '', created.tick), now);
          created.frame = requestAnimationFrame(created.flush);
          return;
        }

        pacedByGeneration.delete(generationId);
        for (const done of created.onDrain) {
          done();
        }
      },
    };
    created.frame = requestAnimationFrame(created.flush);
    pacedByGeneration.set(generationId, created);
    paced = created;
  }
  paced.queue += text;
}

function afterPacedDrain(generationId: string, then: () => void) {
  const paced = pacedByGeneration.get(generationId);
  if (!paced) {
    return false;
  }
  paced.finalized = true;
  paced.onDrain.push(then);
  paced.dueAt = performance.now() + PACE_FIRST_TICK_MS;
  paced.frame ??= requestAnimationFrame(paced.flush);
  return true;
}

function discardPacedText(generationId: string) {
  const paced = pacedByGeneration.get(generationId);
  if (!paced) {
    return;
  }
  if (paced.frame !== null) {
    cancelAnimationFrame(paced.frame);
  }
  pacedByGeneration.delete(generationId);
}

function triggerAssistantCompletionHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

const committedGenerations = new Set<string>();

export function resetChatCacheState() {
  committedGenerations.clear();
  pacedByGeneration.clear();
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
    paceStreamingText({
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
    const apply = () =>
      applyGenerationCommitted({
        queryClient,
        chatId,
        generationId,
        message: event.payload.message,
        targetMessageId: generation.targetMessageId,
      });
    if (!afterPacedDrain(generationId, apply)) {
      apply();
    }
    return;
  }
  if (event.type === 'generation.cancelled' || event.type === 'generation.failed') {
    stopSpeechForGeneration(
      event.generationId,
      event.type === 'generation.cancelled' ? 'cancelled' : 'failed',
    );
    discardPacedText(event.generationId);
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
    const handOver = () => {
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
    };
    if (!afterPacedDrain(generationId, handOver)) {
      handOver();
    }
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
