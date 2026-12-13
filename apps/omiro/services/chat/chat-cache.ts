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

// Adds or replaces a message by id, leaving the rest of the list untouched.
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

// Words go straight to the streaming text store, which only the bubble's own
// text reads; the query cache is never touched while a reply arrives.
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
  // A reply that already committed (the new-chat handoff can commit before the
  // paced reveal catches up) must not grow a second streaming bubble.
  if (committedGenerations.has(generationId)) {
    return;
  }
  appendStreamingMessageText(streamingIdFor(generationId), text);
  startLiveReply(chatId, generationId, () => getCachedMessageIds(queryClient, chatId));
}

// Text arrives from the network in bursts (a fast model can send a whole reply
// in ~30ms). Reveal complete words, grouping a larger backlog into short
// phrases so fast generations catch up without turning into a character
// typewriter. Small cadence variation keeps the rhythm from feeling mechanical.
// Master speed knob: multiplies every delay between reveals. 1 = the original quick cadence,
// 2 = about half the speed, 3 = slow and deliberate. Tweak this one to feel the timing.
export const PACE_DELAY_SCALE = 3;
const PACE_FIRST_TICK_MS = 42;
const PACE_MEDIUM_BACKLOG_CHARS = 48;
const PACE_LARGE_BACKLOG_CHARS = 120;
const PACE_VARIATION_MS = [0, 9, 17, 5, 13] as const;

type PacedText = {
  queue: string;
  frame: number | null;
  // When the next chunk is due. Chunks go out on frame boundaries, so a busy
  // JS thread delays one frame instead of shifting the whole rhythm.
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

// CJK text has no spaces, so each character counts as its own word. Otherwise a whole
// reply would sit in the queue until it commits.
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
          // Keep the cadence drift-free, but never owe more than the one chunk
          // a frame can show after a stall.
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

// Runs `then` once everything queued for this generation has been shown.
// Returns false when nothing is pending, so the caller can run it right away.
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

// The single place that knows what happens when a generation commits --
// shared by useSendMessage (every reply after the first) and useStartChat
// (the very first reply in a brand-new chat, whose own subscription has to
// stay registered where it already is; see use-start-chat.ts for why it
// can't just wait for the destination screen to adopt the handoff and
// drive this from there).
// A generation can be observed by two subscriptions while a new chat hands its
// stream to the chat screen; the commit must only land once.
const committedGenerations = new Set<string>();

// Test seam: generation ids are random in the app, but fixtures reuse them.
export function resetChatCacheState() {
  committedGenerations.clear();
  pacedByGeneration.clear();
}

// Starts a spoken reply the moment its audio is known, without waiting for the text to
// finish revealing. Safe to call again for the same reply. A reply that was already spoken
// live, clip by clip while it streamed, is not played again from its stored file.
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
    // A fast model hands over the whole reply in one burst; let the paced
    // reveal catch up before the committed message replaces it.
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
    // The stream pauses here and the assistant message is now persisted: hand
    // the streaming bubble over to it once the refetch has it, never before.
    const { generationId } = event;
    const handOver = () => {
      void invalidateChatQueries(queryClient, chatId).then(() => {
        const knownIds = getLiveChat(chatId).turn?.knownIds;
        const items = queryClient.getQueryData<ChatMessageItem[]>(chatKeys.messages(chatId)) ?? [];
        // A cold adopt has no baseline id set, so every assistant message looks
        // unknown. The reply that just paused is the newest persisted one.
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
