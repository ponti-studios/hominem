import type { GenerationEvent } from '@hominem/chat';
// @vitest-environment jsdom
import type { GenerationClientInputEvent, GenerationClientState } from '@hominem/chat/client';
import type { Chat, ChatMessageDto } from '@hominem/rpc/types';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createChatTurnAdapter,
  type ChatTurnClient,
  type ChatTurnController,
  type ChatTurnStartInput,
  type ChatTurnSendInput,
} from '~/services/chat/outbox/chat-turn-adapter';
import { chatKeys } from '~/services/notes/query-keys';

vi.mock('~/services/storage/mmkv', () => {
  const store = new Map<string, string | boolean>();
  return {
    storage: {
      getString: (key: string) => {
        const value = store.get(key);
        return typeof value === 'string' ? value : undefined;
      },
      getBoolean: (key: string) => {
        const value = store.get(key);
        return typeof value === 'boolean' ? value : undefined;
      },
      remove: (key: string) => {
        store.delete(key);
      },
      set: (key: string, value: string | boolean) => {
        store.set(key, value);
      },
    },
    subscribeToStorageKey: () => () => undefined,
  };
});
vi.mock('~/components/media/audio-playback.service', () => ({
  hasStreamedSpeech: vi.fn(() => false),
  playAudioReply: vi.fn(),
  playSpeechChunk: vi.fn(),
  restartSpeechForGeneration: vi.fn(),
  stopSpeechForGeneration: vi.fn(),
}));
vi.mock('~/services/tasks/sync-chat-tasks', () => ({ syncAfterChatTasks: vi.fn() }));
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));
vi.mock('~/services/chat/use-chat-messages', () => ({
  toMessageOutput: (message: Record<string, unknown>) => ({
    id: message.id,
    renderKey: message.id,
    role: message.role,
    message: message.content,
    createdAt: message.createdAt,
    chatId: message.chatId,
    reasoning: message.reasoning,
    toolCalls: message.toolCalls,
    isStreaming: false,
  }),
}));

const chat = {
  id: 'chat-1',
  userId: 'user-1',
  title: 'Test chat',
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

function acceptedEvent(chatId = 'chat-1', generationId = 'gen-1'): GenerationEvent {
  return {
    version: 1,
    type: 'generation.accepted',
    generationId,
    sequence: 1,
    payload: {
      type: 'generation.accepted',
      chatId,
      chat: { ...chat, id: chatId },
      userMessage: { ...userMessage, chatId },
    },
  };
}

function stateFor(generationId: string): GenerationClientState {
  return {
    generationId,
    phase: 'preparing',
    text: '',
    reasoning: '',
    toolSteps: [],
    lastDurableSequence: 0,
    error: null,
  };
}

function controllerFor(
  generationId: string,
  emit: (
    listener: (state: GenerationClientState, event: GenerationClientInputEvent) => void,
  ) => void,
  cancelSpy = vi.fn(),
): ChatTurnController {
  return {
    done: Promise.resolve(stateFor(generationId)),
    subscribe(listener) {
      queueMicrotask(() => emit(listener));
      return () => undefined;
    },
    cancel: cancelSpy,
  };
}

function makeClient(options: {
  accepted?: GenerationEvent;
  events?: GenerationEvent[];
  reject?: unknown;
  getGeneration?: (input: { chatId: string; generationId: string }) => Promise<{ status?: string }>;
}) {
  const sent: ChatTurnSendInput[] = [];
  const started: ChatTurnStartInput[] = [];
  const cancel = vi.fn();
  const client: ChatTurnClient = {
    send(input) {
      sent.push(input);
      return controllerFor(
        input.generationId,
        (listener) => {
          if (options.reject) {
            listener(stateFor(input.generationId), {
              version: 1,
              generationId: input.generationId,
              event: {
                type: 'error',
                message: options.reject instanceof Error ? options.reject.message : 'error',
              },
            });
            return;
          }
          listener(stateFor(input.generationId), options.accepted ?? acceptedEvent());
          for (const event of options.events ?? []) {
            listener(stateFor(input.generationId), event);
          }
        },
        cancel,
      );
    },
    start(input) {
      started.push(input);
      return controllerFor(
        input.generationId,
        (listener) => {
          if (options.reject) {
            listener(stateFor(input.generationId), {
              version: 1,
              generationId: input.generationId,
              event: {
                type: 'error',
                message: options.reject instanceof Error ? options.reject.message : 'error',
              },
            });
            return;
          }
          listener(stateFor(input.generationId), options.accepted ?? acceptedEvent());
        },
        cancel,
      );
    },
    getGeneration: options.getGeneration ?? (async () => ({ status: 'running' })),
  };
  return { client, sent, started, cancel };
}

function preferences() {
  return {
    responseLength: 'standard' as const,
    replyStyle: 'partner' as const,
    replyModel: 'model-1',
  };
}

describe('createChatTurnAdapter', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('submits to an existing chat, caches the accepted user message, and hands off the request', async () => {
    const queryClient = new QueryClient();
    const { client, sent } = makeClient({});
    const onAccepted = vi.fn();
    const adapter = createChatTurnAdapter({
      client,
      queryClient,
      getPreferences: preferences,
      onAccepted,
    });

    const acceptance = await adapter.submit(
      {
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-1',
        message: 'Hello',
        responseModality: 'audio',
      },
      new AbortController().signal,
    );

    expect(acceptance).toEqual({ chatId: 'chat-1', generationId: 'gen-1' });
    expect(sent).toEqual([
      {
        chatId: 'chat-1',
        generationId: 'gen-1',
        message: 'Hello',
        responseModality: 'audio',
        responseLength: 'standard',
        replyStyle: 'partner',
        replyModel: 'model-1',
      },
    ]);
    expect(onAccepted).toHaveBeenCalledWith({
      target: { kind: 'chat', chatId: 'chat-1' },
      acceptance: { chatId: 'chat-1', generationId: 'gen-1' },
    });
    expect(queryClient.getQueryData(chatKeys.messages('chat-1'))).toEqual([
      expect.objectContaining({ id: 'user-1', message: 'Hello' }),
    ]);
  });

  it('starts a new chat, hydrates its caches, and reports acceptance with the created chat id', async () => {
    const queryClient = new QueryClient();
    const { client, started } = makeClient({
      accepted: acceptedEvent('chat-new', 'gen-new'),
    });
    const onAccepted = vi.fn();
    const adapter = createChatTurnAdapter({
      client,
      queryClient,
      getPreferences: preferences,
      onAccepted,
    });

    const acceptance = await adapter.submit({
      target: { kind: 'new-chat' },
      generationId: 'gen-new',
      message: 'Start this chat',
      responseModality: 'audio',
    });

    expect(acceptance).toEqual({ chatId: 'chat-new', generationId: 'gen-new' });
    expect(started).toEqual([
      {
        generationId: 'gen-new',
        title: 'Start this chat',
        message: 'Start this chat',
        responseModality: 'audio',
        responseLength: 'standard',
        replyStyle: 'partner',
        replyModel: 'model-1',
      },
    ]);
    expect(queryClient.getQueryData(chatKeys.activeChat('chat-new'))).toMatchObject({
      id: 'chat-new',
      title: 'Test chat',
    });
    expect(queryClient.getQueryData(chatKeys.messages('chat-new'))).toEqual([
      expect.objectContaining({ id: 'user-1', message: 'Hello' }),
    ]);
    expect(onAccepted).toHaveBeenCalledWith({
      target: { kind: 'new-chat' },
      acceptance: { chatId: 'chat-new', generationId: 'gen-new' },
    });
  });

  it('aborts and rejects before acceptance when the signal is cancelled', async () => {
    const queryClient = new QueryClient();
    const cancel = vi.fn();
    const client: ChatTurnClient = {
      send() {
        return {
          done: new Promise<GenerationClientState>(() => {}),
          subscribe: () => () => undefined,
          cancel,
        };
      },
      start() {
        throw new Error('not used');
      },
      getGeneration: async () => ({}),
    };
    const adapter = createChatTurnAdapter({
      client,
      queryClient,
      getPreferences: preferences,
    });
    const controller = new AbortController();

    const submission = adapter.submit(
      {
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-abort',
        message: 'Stop',
      },
      controller.signal,
    );
    controller.abort();

    await expect(submission).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('reconciles an existing chat through generation lookup', async () => {
    const queryClient = new QueryClient();
    const lookup = vi.fn(async () => ({ status: 'running' }));
    const { client } = makeClient({ getGeneration: lookup });
    const adapter = createChatTurnAdapter({
      client,
      queryClient,
      getPreferences: preferences,
    });

    const result = await adapter.reconcile({
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: 'gen-1',
      message: 'Hello',
    });

    expect(result).toEqual({
      status: 'accepted',
      acceptance: { chatId: 'chat-1', generationId: 'gen-1' },
    });
    expect(lookup).toHaveBeenCalledWith({ chatId: 'chat-1', generationId: 'gen-1' });
  });

  it('maps a 404 generation lookup to not_accepted and other lookup errors to unknown', async () => {
    const queryClient = new QueryClient();
    const missing = makeClient({
      getGeneration: async () => {
        throw Object.assign(new Error('not found'), { status: 404 });
      },
    });
    const adapterMissing = createChatTurnAdapter({
      client: missing.client,
      queryClient,
      getPreferences: preferences,
    });
    await expect(
      adapterMissing.reconcile({
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-1',
        message: 'Hello',
      }),
    ).resolves.toEqual({ status: 'not_accepted' });

    const down = makeClient({
      getGeneration: async () => {
        throw new Error('network down');
      },
    });
    const adapterDown = createChatTurnAdapter({
      client: down.client,
      queryClient,
      getPreferences: preferences,
    });
    await expect(
      adapterDown.reconcile({
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-1',
        message: 'Hello',
      }),
    ).resolves.toEqual({ status: 'unknown' });
  });

  it('reconciles a new chat by replaying start with the same generation id', async () => {
    const queryClient = new QueryClient();
    const { client, started } = makeClient({
      accepted: acceptedEvent('chat-new', 'gen-new'),
    });
    const adapter = createChatTurnAdapter({
      client,
      queryClient,
      getPreferences: preferences,
    });

    const result = await adapter.reconcile({
      target: { kind: 'new-chat' },
      generationId: 'gen-new',
      message: 'Start this chat',
    });

    expect(result).toEqual({
      status: 'accepted',
      acceptance: { chatId: 'chat-new', generationId: 'gen-new' },
    });
    expect(started[0]).toMatchObject({
      generationId: 'gen-new',
      message: 'Start this chat',
    });
  });
});
