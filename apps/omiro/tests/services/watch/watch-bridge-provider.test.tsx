// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OutboxRecord } from '~/services/outbox/core/types';

type BroadcastListener = (event: unknown) => void;

interface RecordingEvent {
  path: string;
  uri: string;
  input: string;
  durationMs: number;
  turnId?: string;
  taskIdentifier?: string;
}

interface SidebarState {
  pinned: { kind: string; id: string; title: string; updatedAt?: string }[];
  chats: { kind: string; id: string; title: string; updatedAt?: string }[];
  notes: { kind: string; id: string; title: string; updatedAt?: string }[];
}

interface GenerationState {
  chatId: string | null;
  generationId: string | null;
  stage:
    | 'preparing'
    | 'running'
    | 'stopping'
    | 'awaiting_confirmation'
    | 'committed'
    | 'cancelled'
    | 'failed'
    | null;
  error: string | null;
  cancel: (() => Promise<void> | void) | null;
}

interface PlaybackState {
  activeMessageId: string | null;
  playing: boolean;
  auto: boolean;
  paused?: boolean;
}

interface RecordingState {
  ownerId: string | null;
  state: 'IDLE' | 'RECORDING' | 'PAUSED' | 'STOPPING';
  startedAt: number | null;
}

const mocks = vi.hoisted(() => {
  const listeners: { onCommand?: BroadcastListener; onRecording?: BroadcastListener } = {};
  const linkState = 'CONNECTED';
  const replace = vi.fn();
  const activeChatTitle: { value: string | undefined } = { value: undefined };
  const sidebar: SidebarState = { pinned: [], chats: [], notes: [] };
  const generation: GenerationState = {
    chatId: null,
    generationId: null,
    stage: null,
    error: null,
    cancel: null,
  };
  const playback: PlaybackState = { activeMessageId: null, playing: false, auto: false };
  const recording: RecordingState = { ownerId: null, state: 'IDLE', startedAt: null };
  const operations: OutboxRecord[] = [];
  return {
    listeners,
    replace,
    sidebar,
    generation,
    playback,
    recording,
    activeChatTitle,
    isOnline: true,
    recorderOwnerActive: false,
    operations,
    enqueue: vi.fn(),
    bridge: {
      activate: vi.fn(),
      addListener: vi.fn((eventName: string, listener: BroadcastListener) => {
        if (eventName === 'onCommand') {
          listeners.onCommand = listener;
        } else if (eventName === 'onRecording') {
          listeners.onRecording = listener;
        }
        return {
          remove: () => {
            if (eventName === 'onCommand') {
              listeners.onCommand = undefined;
            } else if (eventName === 'onRecording') {
              listeners.onRecording = undefined;
            }
          },
        };
      }),
      completeRecording: vi.fn(),
      discardRecording: vi.fn(),
      endProcessing: vi.fn(),
      getLinkState: vi.fn(() => linkState),
      sendCommandToWatch: vi.fn(),
      setStatus: vi.fn(),
    },
    usePathname: vi.fn(() => '/chats/chat-1'),
    useRouter: vi.fn(() => ({ replace })),
  };
});

vi.mock('expo-router', () => ({
  usePathname: mocks.usePathname,
  useRouter: mocks.useRouter,
}));

vi.mock('@hominem/telemetry', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('~/services/navigation/launch-state', () => ({
  readLastThread: vi.fn(() => null),
}));

vi.mock('~/services/chat', () => ({
  useActiveChat: () => ({
    data: mocks.activeChatTitle.value
      ? { id: 'chat-1', title: mocks.activeChatTitle.value }
      : undefined,
  }),
}));

vi.mock('~/services/inbox/use-sidebar', () => ({
  useSidebar: () => mocks.sidebar,
}));

vi.mock('~/hooks/use-network-status', () => ({
  useNetworkStatus: () => ({ isOnline: mocks.isOnline }),
}));

vi.mock('~/modules/watch-bridge', () => ({
  default: mocks.bridge,
}));

vi.mock('~/services/outbox/expo/outbox-provider', () => ({
  useOutbox: () => ({
    accountId: 'account-1',
    container: { enqueue: mocks.enqueue },
  }),
  useOutboxOperations: () => ({
    accountId: 'account-1',
    operations: mocks.operations,
    retry: vi.fn(),
    discard: vi.fn(),
  }),
}));

const discardRecording = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const stopAudioReply = vi.hoisted(() => vi.fn());
const toggleAudioPause = vi.hoisted(() => vi.fn());

vi.mock('~/components/media/audio.service', () => ({
  discardRecording,
  getRecordingCoreSnapshot: () => mocks.recording,
  getRecordingSnapshot: () => mocks.recording,
  isRecorderActive: () => mocks.recorderOwnerActive,
  subscribeRecording: () => () => undefined,
}));

vi.mock('~/components/media/audio-playback.service', () => ({
  getPlaybackSnapshot: () => mocks.playback,
  stopAudioReply,
  subscribePlayback: () => () => undefined,
  toggleAudioPause,
}));

vi.mock('~/services/chat/phone-generation-store', () => ({
  cancelPhoneGeneration: vi.fn(async () => true),
  getPhoneGeneration: () => mocks.generation,
  subscribePhoneGeneration: () => () => undefined,
}));

const requestPhoneRecordingStop = vi.hoisted(() => vi.fn());

vi.mock('~/services/voice/recorder-command-store', () => ({
  requestPhoneRecordingStop,
}));

const { WatchBridgeProvider } = await import('~/services/watch/watch-bridge-provider');

const TURN_ID = '11111111-1111-4111-8111-111111111111';

function operation(overrides: Partial<OutboxRecord> = {}): OutboxRecord {
  return {
    id: 'op-1',
    accountId: 'account-1',
    kind: 'watch-chat-turn',
    idempotencyKey: `watch:${TURN_ID}`,
    orderingKey: 'chat:chat-1',
    payloadVersion: 1,
    payload: {
      turnId: TURN_ID,
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: TURN_ID,
    },
    state: 'queued',
    attempts: 0,
    nextAttemptAt: 0,
    leaseOwner: null,
    leaseExpiresAt: null,
    lastError: null,
    result: null,
    createdAt: 0,
    updatedAt: 0,
    deliveredAt: null,
    assets: [],
    ...overrides,
  };
}

function emitCommand(command: string) {
  act(() => {
    mocks.listeners.onCommand?.({ command });
  });
}

function emitRecording(event: RecordingEvent) {
  act(() => {
    mocks.listeners.onRecording?.(event);
  });
}

describe('WatchBridgeProvider', () => {
  beforeEach(() => {
    mocks.operations.length = 0;
    mocks.enqueue.mockReset();
    mocks.enqueue.mockResolvedValue({
      id: `watch:${TURN_ID}`,
    });
    vi.clearAllMocks();
    mocks.replace.mockReset();
    mocks.usePathname.mockReturnValue('/chats/chat-1');
    mocks.activeChatTitle.value = 'Planning the week';
    mocks.sidebar = {
      pinned: [],
      chats: [
        {
          kind: 'chat',
          id: 'chat-1',
          title: 'Planning the week',
          updatedAt: '2026-12-18T09:00:00Z',
        },
        { kind: 'chat', id: 'chat-2', title: 'Older chat', updatedAt: '2026-12-17T09:00:00Z' },
        { kind: 'note', id: 'note-1', title: 'A note', updatedAt: '2026-12-18T10:00:00Z' },
      ],
      notes: [],
    };
    mocks.isOnline = true;
    mocks.generation = {
      chatId: null,
      generationId: null,
      stage: null,
      error: null,
      cancel: null,
    };
    mocks.playback = { activeMessageId: null, playing: false, auto: false };
    mocks.recording = { ownerId: null, state: 'IDLE', startedAt: null };
    mocks.recorderOwnerActive = false;
    discardRecording.mockReset();
  });

  afterEach(() => {
    mocks.listeners.onCommand = undefined;
    mocks.listeners.onRecording = undefined;
  });

  it('activates the bridge and publishes the current chat and conversation list', () => {
    renderHook(() => WatchBridgeProvider());

    expect(mocks.bridge.activate).toHaveBeenCalledTimes(1);
    expect(mocks.bridge.setStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationState: 'IDLE',
        processingPhase: 'idle',
        phoneLinkState: 'CONNECTING',
        deliveryState: 'NONE',
        revision: expect.any(Number),
        conversation: { id: 'chat-1', title: 'Planning the week' },
        conversations: [
          expect.objectContaining({ id: 'chat-1', title: 'Planning the week' }),
          expect.objectContaining({ id: 'chat-2', title: 'Older chat' }),
        ],
      }),
    );
  });

  it('publishes a new-chat conversation when on the new chat screen', () => {
    mocks.usePathname.mockReturnValue('/new-chat');
    renderHook(() => WatchBridgeProvider());

    const payload = mocks.bridge.setStatus.mock.calls.at(-1)?.[0];
    expect(payload.conversation).toEqual({ id: '__new__', title: 'New conversation' });
  });

  it('handles pause, stop-phone-recording, and interrupt commands', () => {
    renderHook(() => WatchBridgeProvider());

    emitCommand('toggle-pause');
    expect(toggleAudioPause).toHaveBeenCalledTimes(1);

    emitCommand('stop-phone-recording');
    expect(requestPhoneRecordingStop).toHaveBeenCalledTimes(1);

    mocks.recorderOwnerActive = true;
    mocks.recording = { ownerId: 'owner-1', state: 'RECORDING', startedAt: 1 };
    emitCommand('interrupt-and-record:turn-1');

    expect(stopAudioReply).toHaveBeenCalledTimes(1);
    expect(discardRecording).toHaveBeenCalledWith('owner-1', 'user-cancelled');
  });

  it('switches conversations only between turns', () => {
    renderHook(() => WatchBridgeProvider());

    mocks.generation = {
      chatId: 'chat-1',
      generationId: 'g1',
      stage: 'running',
      error: null,
      cancel: null,
    };
    emitCommand('switch-conversation:chat-2');
    expect(mocks.replace).not.toHaveBeenCalled();

    mocks.generation = {
      chatId: null,
      generationId: null,
      stage: null,
      error: null,
      cancel: null,
    };
    emitCommand('new-conversation');
    expect(mocks.replace).toHaveBeenCalledWith('/(protected)/new-chat');

    emitCommand('switch-conversation:chat-2');
    expect(mocks.replace).toHaveBeenCalledWith('/(protected)/chats/chat-2');
  });

  it('enqueues a Watch recording for the open chat without transcribing in the provider', async () => {
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: `/pending/${TURN_ID}.m4a`,
      uri: `file:///pending/${TURN_ID}.m4a`,
      input: 'Apple Watch microphone',
      durationMs: 1200,
      turnId: TURN_ID,
      taskIdentifier: 'task-1',
    });

    await waitFor(() => expect(mocks.enqueue).toHaveBeenCalledTimes(1));
    expect(mocks.enqueue).toHaveBeenCalledWith({
      accountId: 'account-1',
      kind: 'watch-chat-turn',
      idempotencyKey: `watch:${TURN_ID}`,
      orderingKey: 'chat:chat-1',
      payload: {
        turnId: TURN_ID,
        taskIdentifier: 'task-1',
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: TURN_ID,
      },
      assets: [
        {
          storage: 'external',
          ref: `file:///pending/${TURN_ID}.m4a`,
          name: `watch-${TURN_ID}.m4a`,
        },
      ],
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.bridge.completeRecording).not.toHaveBeenCalled();
    expect(mocks.bridge.endProcessing).not.toHaveBeenCalled();
  });

  it('navigates to a new chat when a Watch clip arrives outside a chat', async () => {
    mocks.usePathname.mockReturnValue('/settings');
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: `/pending/${TURN_ID}.m4a`,
      uri: `file:///pending/${TURN_ID}.m4a`,
      input: 'Apple Watch microphone',
      durationMs: 900,
      turnId: TURN_ID,
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/(protected)/new-chat'));
    expect(mocks.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        orderingKey: 'new-chat',
        payload: expect.objectContaining({ target: { kind: 'new-chat' } }),
      }),
    );
  });

  it('reports an enqueue failure, ends the background task, and keeps the clip recoverable', async () => {
    mocks.enqueue.mockRejectedValueOnce(new Error('disk full'));
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: `/pending/${TURN_ID}.m4a`,
      uri: `file:///pending/${TURN_ID}.m4a`,
      input: 'Apple Watch microphone',
      durationMs: 800,
      turnId: TURN_ID,
      taskIdentifier: 'task-2',
    });

    await waitFor(() => expect(mocks.bridge.endProcessing).toHaveBeenCalledWith('task-2'));
    expect(mocks.bridge.completeRecording).not.toHaveBeenCalled();
    expect(mocks.bridge.discardRecording).not.toHaveBeenCalled();
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
    });
  });

  it('shows a queued Watch operation as transcribing until its transcript checkpoint exists', () => {
    mocks.operations.push(operation());
    const { rerender } = renderHook(() => WatchBridgeProvider());
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'transcribing',
    });

    mocks.operations.splice(
      0,
      1,
      operation({
        payload: {
          turnId: TURN_ID,
          target: { kind: 'chat', chatId: 'chat-1' },
          generationId: TURN_ID,
          transcript: 'hello from the watch',
        },
      }),
    );
    rerender();
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'thinking',
    });
  });

  it('surfaces a needs-attention Watch operation as a processing error', () => {
    mocks.operations.push(
      operation({
        state: 'needs_attention',
        lastError: 'Omiro didn’t catch any words in that recording.',
      }),
    );
    renderHook(() => WatchBridgeProvider());

    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
      errorMessage: 'Omiro didn’t catch any words in that recording.',
    });
    expect(mocks.bridge.completeRecording).not.toHaveBeenCalled();
  });
});
