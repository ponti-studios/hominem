// @vitest-environment jsdom
import type { GenerationEvent } from '@hominem/chat';
import type { Chat, ChatMessageDto } from '@hominem/rpc/types';
import { waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chatKeys } from '~/services/notes/query-keys';

import { streamFromRequest } from '../../mocks/chat-transport';
import { mockMmkvModule } from '../../mocks/mmkv';
import { renderHookWithQueryClient } from '../../utils/render-hook';

const mockImpactAsync = vi.fn().mockResolvedValue(undefined);
const mockPlayAudioReply = vi.fn();
const mockPlaySpeechChunk = vi.fn();
const mockHasStreamedSpeech = vi.fn(() => false);
const mockRandomUUID = vi.fn();
const mockGetAuthHeaders = vi.fn().mockResolvedValue({});
const mockTransportRequest = vi.fn();

const chat = {
  id: 'chat-1',
  userId: 'user-1',
  title: 'Test',
  archivedAt: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
} satisfies Chat;

const userMessage = {
  id: 'user-1',
  chatId: 'chat-1',
  userId: 'user-1',
  role: 'user',
  content: 'Hello',
  files: null,
  toolCalls: null,
  reasoning: null,
  parentMessageId: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
} satisfies ChatMessageDto;

const committedMessageWithAudio = {
  id: 'assistant-1',
  chatId: 'chat-1',
  userId: 'user-1',
  role: 'assistant',
  content: 'A durable reply.',
  files: [{ type: 'audio', url: 'https://example.com/reply.m4a', mimeType: 'audio/mp4' }],
  toolCalls: null,
  reasoning: null,
  parentMessageId: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
} satisfies ChatMessageDto;

vi.mock('~/services/tasks/sync-chat-tasks', () => ({
  syncAfterChatTasks: vi.fn(),
}));
vi.mock('~/services/storage/mmkv', () => mockMmkvModule());
vi.mock('expo-crypto', () => ({ randomUUID: mockRandomUUID }));
vi.mock('expo-haptics', () => ({
  impactAsync: mockImpactAsync,
  ImpactFeedbackStyle: { Light: 'light' },
}));
vi.mock('~/components/media/audio-playback.service', () => ({
  playAudioReply: mockPlayAudioReply,
  playSpeechChunk: mockPlaySpeechChunk,
  hasStreamedSpeech: mockHasStreamedSpeech,
  restartSpeechForGeneration: vi.fn(),
  stopSpeechForGeneration: vi.fn(),
}));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ getAuthHeaders: mockGetAuthHeaders }),
}));
vi.mock('@react-native-community/netinfo', () => ({
  default: { fetch: vi.fn().mockResolvedValue({ isConnected: true }) },
}));
vi.mock('@hominem/chat/transport/xhr', () => ({
  xhrChatTransport: () => ({
    request: mockTransportRequest,
    stream: streamFromRequest(mockTransportRequest),
  }),
}));
vi.mock('~/services/chat/use-chat-messages', () => ({
  toMessageOutput: (message: {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    files?: { type: string; url: string }[] | null;
  }) => {
    const audioFile = message.files?.find((file) => file.type === 'audio');
    return {
      id: message.id,
      role: message.role,
      message: message.content,
      audio: audioFile ? { url: audioFile.url } : null,
    };
  },
}));
vi.mock('~/services/inbox/inbox-refresh', () => ({ invalidateInboxQueries: vi.fn() }));
vi.mock('~/constants', () => ({ API_BASE_URL: 'http://localhost:4040' }));

const { useStartChat } = await import('~/services/chat/use-start-chat');
const { resetChatCacheState } = await import('~/services/chat/chat-cache');
const { takeGenerationHandoff } = await import('~/services/chat/generation-handoff');

describe('useStartChat', () => {
  beforeEach(() => {
    mockHasStreamedSpeech.mockReturnValue(false);
    resetChatCacheState();
    mockRandomUUID.mockReturnValue('generation-1');
    mockTransportRequest.mockImplementation(async () => {
      const event: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId: 'generation-1',
        sequence: 1,
        payload: {
          type: 'generation.accepted',
          chatId: 'chat-1',
          chat,
          userMessage,
        },
      };
      return new Response(`data: ${JSON.stringify(event)}\n\n`);
    });
  });

  afterEach(() => vi.clearAllMocks());

  it('reports the chat only after the durable user message is accepted', async () => {
    const { result, queryClient } = renderHookWithQueryClient(() => useStartChat());
    const onAccepted = vi.fn();

    await act(async () => {
      await result.current.startChat({ title: 'Test', message: 'Hello', onAccepted });
    });

    await waitFor(() => expect(onAccepted).toHaveBeenCalledOnce());
    expect(onAccepted).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ chatId: 'chat-1' }) }),
    );
    expect(queryClient.getQueryData(chatKeys.messages('chat-1'))).toEqual([
      expect.objectContaining({ id: 'user-1', message: 'Hello' }),
    ]);
  });

  it('asks for a spoken reply when the chat is started by voice, at the length chosen in settings', async () => {
    const { result } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({
        title: 'Test',
        message: 'Hello',
        responseModality: 'audio',
      });
    });

    const request = mockTransportRequest.mock.calls[0]?.[0];
    expect(JSON.parse(request.init.body)).toMatchObject({
      responseModality: 'audio',
      // A spoken reply is as long as the user asked for; speech streams, so length isn't a cost.
      responseLength: 'standard',
    });
  });

  it('plays speech clips as they arrive and does not replay the stored file after', async () => {
    mockHasStreamedSpeech.mockReturnValue(true);
    mockTransportRequest.mockImplementationOnce(async () => {
      const accepted: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId: 'generation-1',
        sequence: 1,
        payload: { type: 'generation.accepted', chatId: 'chat-1', chat, userMessage },
      };
      const clip: GenerationEvent = {
        version: 1,
        type: 'speech-chunk',
        generationId: 'generation-1',
        sequence: null,
        payload: {
          type: 'speech-chunk',
          index: 0,
          mimeType: 'audio/mpeg',
          data: 'AAEC',
          final: false,
        },
      };
      const committed: GenerationEvent = {
        version: 1,
        type: 'generation.committed',
        generationId: 'generation-1',
        sequence: 2,
        payload: { type: 'generation.committed', message: committedMessageWithAudio },
      };
      const body = [accepted, clip, committed]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      return new Response(body);
    });

    const { result } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({
        title: 'Test',
        message: 'Hello',
        responseModality: 'audio',
      });
    });

    expect(mockPlaySpeechChunk).toHaveBeenCalledWith({
      generationId: 'generation-1',
      type: 'speech-chunk',
      index: 0,
      mimeType: 'audio/mpeg',
      data: 'AAEC',
      final: false,
    });
    expect(mockPlayAudioReply).not.toHaveBeenCalled();
  });

  it('hands off the live controller when the accepted callback navigates to its chat', async () => {
    const { result } = renderHookWithQueryClient(() => useStartChat());
    let handoff: ReturnType<typeof takeGenerationHandoff>;

    await act(async () => {
      await result.current.startChat({
        title: 'Test',
        message: 'Hello',
        onAccepted: () => {
          handoff = takeGenerationHandoff('chat-1');
        },
      });
    });

    expect(handoff?.userMessageId).toBe('user-1');
    expect(handoff?.controller.state.generationId).toBe('generation-1');
  });

  it('does not retain a controller when starting a chat without navigating to it', async () => {
    const { result } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({ title: 'Test', message: 'Hello' });
    });

    expect(takeGenerationHandoff('chat-1')).toBeUndefined();
  });

  it('gives the first assistant reply in a new chat the same haptic + audio treatment as any other reply', async () => {
    mockTransportRequest.mockImplementationOnce(async () => {
      const accepted: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId: 'generation-1',
        sequence: 1,
        payload: { type: 'generation.accepted', chatId: 'chat-1', chat, userMessage },
      };
      const committed: GenerationEvent = {
        version: 1,
        type: 'generation.committed',
        generationId: 'generation-1',
        sequence: 2,
        payload: { type: 'generation.committed', message: committedMessageWithAudio },
      };
      const body = [accepted, committed]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      return new Response(body);
    });

    const { result, queryClient } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({ title: 'Test', message: 'Hello' });
    });

    expect(queryClient.getQueryData(chatKeys.messages('chat-1'))).toEqual([
      expect.objectContaining({ id: 'user-1', message: 'Hello' }),
      expect.objectContaining({ id: 'assistant-1', message: 'A durable reply.' }),
    ]);
    expect(mockImpactAsync).toHaveBeenCalledOnce();
    expect(mockPlayAudioReply).toHaveBeenCalledWith(
      'assistant-1',
      'https://example.com/reply.m4a',
      true,
    );
  });

  it('does not duplicate the assistant reply if commit is delivered more than once', async () => {
    mockTransportRequest.mockImplementationOnce(async () => {
      const accepted: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId: 'generation-1',
        sequence: 1,
        payload: { type: 'generation.accepted', chatId: 'chat-1', chat, userMessage },
      };
      const committedMessage = { ...committedMessageWithAudio, files: null };
      const committedOnce: GenerationEvent = {
        version: 1,
        type: 'generation.committed',
        generationId: 'generation-1',
        sequence: 2,
        payload: { type: 'generation.committed', message: committedMessage },
      };
      // A distinct sequence so the client's own dedupe (keyed on
      // generationId:sequence) doesn't swallow this before it ever reaches
      // applyGenerationCommitted -- the cache-level by-message-id dedupe is
      // what's actually under test here.
      const committedAgain: GenerationEvent = { ...committedOnce, sequence: 3 };
      const body = [accepted, committedOnce, committedAgain]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      return new Response(body);
    });

    const { result, queryClient } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({ title: 'Test', message: 'Hello' });
    });

    expect(queryClient.getQueryData(chatKeys.messages('chat-1'))).toEqual([
      expect.objectContaining({ id: 'user-1', message: 'Hello' }),
      expect.objectContaining({ id: 'assistant-1', message: 'A durable reply.' }),
    ]);
    // The commit lands once per generation, so the side effects (haptic) fire once.
    expect(mockImpactAsync).toHaveBeenCalledOnce();
    expect(mockPlayAudioReply).not.toHaveBeenCalled();
  });

  it('retries an ambiguous failed start under the same generation id', async () => {
    mockRandomUUID.mockReturnValue('generation-2').mockReturnValueOnce('generation-a');
    const requestedIds: string[] = [];
    mockTransportRequest.mockImplementation(async ({ init }: { init: RequestInit }) => {
      const { generationId } = JSON.parse(String(init.body));
      requestedIds.push(generationId);
      if (requestedIds.length === 1) {
        throw new Error('network lost');
      }
      const accepted: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId,
        sequence: 1,
        payload: {
          type: 'generation.accepted',
          chatId: 'chat-1',
          chat,
          userMessage,
        },
      };
      return new Response(`data: ${JSON.stringify(accepted)}\n\n`);
    });

    const { result } = renderHookWithQueryClient(() => useStartChat());
    await expect(result.current.startChat({ title: 'Test', message: 'Hello' })).rejects.toThrow(
      'network lost',
    );
    await act(async () => {
      await result.current.startChat({ title: 'Test', message: 'Hello' });
    });

    expect(requestedIds).toEqual(['generation-a', 'generation-a']);
  });

  it('uses a fresh generation id after a terminal server failure', async () => {
    mockRandomUUID.mockReturnValueOnce('generation-a').mockReturnValue('generation-b');
    const requestedIds: string[] = [];
    mockTransportRequest.mockImplementation(async ({ init }: { init: RequestInit }) => {
      const { generationId } = JSON.parse(String(init.body));
      requestedIds.push(generationId);
      const failed: GenerationEvent = {
        version: 1,
        type: 'generation.failed',
        generationId,
        sequence: 1,
        payload: { type: 'generation.failed', message: 'start failed' },
      };
      return new Response(`data: ${JSON.stringify(failed)}\n\n`);
    });

    const { result } = renderHookWithQueryClient(() => useStartChat());
    await expect(result.current.startChat({ title: 'Test', message: 'Hello' })).rejects.toThrow(
      'start failed',
    );
    await expect(result.current.startChat({ title: 'Test', message: 'Hello' })).rejects.toThrow(
      'start failed',
    );

    expect(requestedIds).toEqual(['generation-a', 'generation-b']);
  });

  it('uses a caller-provided generation id for a retryable Watch turn', async () => {
    const requestedIds: string[] = [];
    mockTransportRequest.mockImplementation(async ({ init }: { init: RequestInit }) => {
      const { generationId } = JSON.parse(String(init.body));
      requestedIds.push(generationId);
      const accepted: GenerationEvent = {
        version: 1,
        type: 'generation.accepted',
        generationId,
        sequence: 1,
        payload: {
          type: 'generation.accepted',
          chatId: 'chat-1',
          chat,
          userMessage,
        },
      };
      return new Response(`data: ${JSON.stringify(accepted)}\n\n`);
    });
    const { result } = renderHookWithQueryClient(() => useStartChat());

    await act(async () => {
      await result.current.startChat({
        title: 'Test',
        message: 'Hello',
        generationId: '123e4567-e89b-12d3-a456-426614174000',
      });
    });

    expect(requestedIds).toEqual(['123e4567-e89b-12d3-a456-426614174000']);
    expect(mockRandomUUID).not.toHaveBeenCalled();
  });

  it('surfaces a durable generation failure from the stream', async () => {
    mockTransportRequest.mockImplementationOnce(async () => {
      const event: GenerationEvent = {
        version: 1,
        generationId: 'generation-1',
        sequence: 1,
        type: 'generation.failed',
        payload: { type: 'generation.failed', message: 'start failed' },
      };
      return new Response(`data: ${JSON.stringify(event)}\n\n`);
    });

    const { result } = renderHookWithQueryClient(() => useStartChat());
    await expect(result.current.startChat({ title: 'Test', message: 'Hello' })).rejects.toThrow(
      'start failed',
    );
    expect(mockTransportRequest).toHaveBeenCalledOnce();
  });
});
