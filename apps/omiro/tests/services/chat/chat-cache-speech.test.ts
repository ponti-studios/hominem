// @vitest-environment jsdom
import type { GenerationClientInputEvent } from '@hominem/chat/client';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handleChatGenerationEvent, resetChatCacheState } from '~/services/chat/chat-cache';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { clearLiveChat } from '~/services/chat/live-turn-store';

import { mockMmkvModule } from '../../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());
vi.mock('~/services/tasks/sync-chat-tasks', () => ({ syncAfterChatTasks: vi.fn() }));
const speech = vi.hoisted(() => ({
  hasStreamedSpeech: vi.fn(() => false),
  playAudioReply: vi.fn(),
  playSpeechChunk: vi.fn(),
  restartSpeechForGeneration: vi.fn(),
  stopSpeechForGeneration: vi.fn(),
}));
vi.mock('~/components/media/audio-playback.service', () => speech);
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

const failed: GenerationClientInputEvent = {
  version: 1,
  type: 'generation.failed',
  generationId: GENERATION_ID,
  sequence: 3,
  payload: { type: 'generation.failed', message: 'The provider failed.' },
};

const cancelled: GenerationClientInputEvent = {
  version: 1,
  type: 'generation.cancelled',
  generationId: GENERATION_ID,
  sequence: 3,
  payload: { type: 'generation.cancelled' },
};

const retried: GenerationClientInputEvent = {
  version: 1,
  type: 'generation.retry_scheduled',
  generationId: GENERATION_ID,
  sequence: 2,
  payload: { type: 'generation.retry_scheduled', attempt: 1, maxAttempts: 2 },
};

describe('chat cache and the spoken reply', () => {
  const send = (event: GenerationClientInputEvent) =>
    handleChatGenerationEvent({
      queryClient: new QueryClient(),
      chatId: CHAT_ID,
      generation,
      event,
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    clearLiveChat(CHAT_ID);
    resetChatCacheState();
  });

  it('goes quiet when the run fails', () => {
    send(failed);
    expect(speech.stopSpeechForGeneration).toHaveBeenCalledExactlyOnceWith(GENERATION_ID, 'failed');
  });

  it('goes quiet when the run is cancelled', () => {
    send(cancelled);
    expect(speech.stopSpeechForGeneration).toHaveBeenCalledExactlyOnceWith(
      GENERATION_ID,
      'cancelled',
    );
  });

  it('tells the player which chat a clip belongs to, so what was heard can be reported', () => {
    send({
      version: 1,
      type: 'speech-chunk',
      generationId: GENERATION_ID,
      sequence: null,
      payload: {
        type: 'speech-chunk',
        index: 0,
        mimeType: 'audio/mpeg',
        data: 'AAAA',
        final: false,
      },
    });
    expect(speech.playSpeechChunk).toHaveBeenCalledExactlyOnceWith({
      generationId: GENERATION_ID,
      chatId: CHAT_ID,
      type: 'speech-chunk',
      index: 0,
      mimeType: 'audio/mpeg',
      data: 'AAAA',
      final: false,
    });
  });

  it('drops what was spoken when the provider turn is retried, without stopping the run for good', () => {
    send(retried);
    expect(speech.restartSpeechForGeneration).toHaveBeenCalledExactlyOnceWith(GENERATION_ID);
    expect(speech.stopSpeechForGeneration).not.toHaveBeenCalled();
  });
});
