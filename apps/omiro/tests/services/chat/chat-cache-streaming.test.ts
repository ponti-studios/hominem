// @vitest-environment jsdom
import type { GenerationClientInputEvent } from '@hominem/chat/client';
import type { ChatMessageDto } from '@hominem/rpc/types';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ChatMessageItem } from '~/components/chat';
import { handleChatGenerationEvent, resetChatCacheState } from '~/services/chat/chat-cache';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { deriveChatRows } from '~/services/chat/chat-rows';
import { clearLiveChat, getLiveChat } from '~/services/chat/live-turn-store';
import { getStreamingMessageText } from '~/services/chat/streaming-text-store';
import { chatKeys } from '~/services/notes/query-keys';

import { mockMmkvModule } from '../../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());

vi.mock('~/services/tasks/sync-chat-tasks', () => ({ syncAfterChatTasks: vi.fn() }));
vi.mock('~/components/media/audio-playback.service', () => ({ playAudioReply: vi.fn() }));
vi.mock('~/services/chat/use-chat-messages', () => ({
  toMessageOutput: (message: { id: string; role: 'user' | 'assistant'; content: string }) => ({
    id: message.id,
    renderKey: message.id,
    role: message.role,
    message: message.content,
    createdAt: '2026-01-01',
    chatId: 'chat-1',
    reasoning: null,
    toolCalls: null,
    files: null,
  }),
}));
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const CHAT_ID = 'chat-1';
const GENERATION_ID = 'gen-1';

const generation: ChatGenerationState = {
  id: GENERATION_ID,
  chatId: CHAT_ID,
  stage: 'running',
  lastDurableSequence: 0,
};

const committed = {
  id: 'assistant-1',
  chatId: CHAT_ID,
  userId: 'user-1',
  role: 'assistant',
  content: 'Hello there, friend.',
  files: null,
  toolCalls: null,
  reasoning: null,
  parentMessageId: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
} satisfies ChatMessageDto;

function textDelta(text: string): GenerationClientInputEvent {
  return {
    version: 1,
    type: 'text-delta',
    generationId: GENERATION_ID,
    sequence: null,
    payload: { type: 'text-delta', text },
  };
}

function commit(): GenerationClientInputEvent {
  return {
    version: 1,
    type: 'generation.committed',
    generationId: GENERATION_ID,
    sequence: 2,
    payload: { type: 'generation.committed', message: committed },
  };
}

describe('chat cache streaming', () => {
  afterEach(() => {
    clearLiveChat(CHAT_ID);
    resetChatCacheState();
  });

  it('shows each delta as soon as it arrives and commits without waiting', () => {
    const queryClient = new QueryClient();
    const read = () => queryClient.getQueryData<ChatMessageItem[]>(chatKeys.messages(CHAT_ID));
    const send = (event: GenerationClientInputEvent) =>
      handleChatGenerationEvent({ queryClient, chatId: CHAT_ID, generation, event });
    const live = () => deriveChatRows(read() ?? [], getLiveChat(CHAT_ID));
    const streamed = () => getStreamingMessageText(`streaming-${GENERATION_ID}`);

    send(textDelta('Hello there, '));
    expect(streamed()).toBe('Hello there, ');
    const row = live().find((m) => m.isStreaming);
    expect(row).toBeDefined();

    send(textDelta('friend.'));
    expect(streamed()).toBe(committed.content);

    send(commit());
    expect(streamed()).toBe('');
    expect(live()).toEqual([
      expect.objectContaining({ role: 'assistant', message: committed.content }),
    ]);
    expect(live()[0]?.renderKey).toBe(row?.renderKey);
  });
});
