// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const transcribeRecording = vi.hoisted(() =>
  vi.fn(async () => ({
    rawText: 'hello from the watch',
    locale: 'en-GB',
    engine: 'speech-analyzer' as const,
    isOnDevice: true as const,
  })),
);

vi.mock('~/services/voice/transcribe-recording', () => ({
  transcribeRecording,
}));

const { WatchBridgeProvider } = await import('~/services/watch/watch-bridge-provider');
const { getWatchTranscriptState, resetWatchTranscriptsForTests, takeWatchTranscript } =
  await import('~/services/watch/watch-transcript-store');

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
    resetWatchTranscriptsForTests();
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
    transcribeRecording.mockReset();
    transcribeRecording.mockResolvedValue({
      rawText: 'hello from the watch',
      locale: 'en-GB',
      engine: 'speech-analyzer',
      isOnDevice: true,
    });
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

  it('transcribes a Watch recording, queues the transcript for the open chat, and shows transcribing status', async () => {
    type TranscriptionResult = Awaited<ReturnType<typeof transcribeRecording>>;
    let resolveTranscription: ((value: TranscriptionResult) => void) | undefined;
    transcribeRecording.mockImplementation(
      () =>
        new Promise<TranscriptionResult>((resolve) => {
          resolveTranscription = resolve;
        }),
    );

    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: '/pending/turn-1.m4a',
      uri: 'file:///pending/turn-1.m4a',
      input: 'Apple Watch microphone',
      durationMs: 1200,
      turnId: 'turn-1',
      taskIdentifier: 'task-1',
    });

    await waitFor(() =>
      expect(transcribeRecording).toHaveBeenCalledWith('file:///pending/turn-1.m4a'),
    );
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'transcribing',
    });

    await act(async () => {
      resolveTranscription?.({
        rawText: '  hello from the watch  ',
        locale: 'en-GB',
        engine: 'speech-analyzer',
        isOnDevice: true,
      });
    });

    await waitFor(() => expect(getWatchTranscriptState()['chat-1']).toHaveLength(1));
    expect(takeWatchTranscript('chat-1')).toMatchObject({
      turnId: 'turn-1',
      transcript: 'hello from the watch',
      taskIdentifier: 'task-1',
    });
    expect(mocks.bridge.completeRecording).not.toHaveBeenCalled();
    expect(mocks.bridge.endProcessing).not.toHaveBeenCalled();
  });

  it('reports an empty transcription and releases the Watch clip', async () => {
    transcribeRecording.mockResolvedValueOnce({
      rawText: '   ',
      locale: 'en-GB',
      engine: 'speech-analyzer',
      isOnDevice: true,
    });
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: '/pending/turn-2.m4a',
      uri: 'file:///pending/turn-2.m4a',
      input: 'Apple Watch microphone',
      durationMs: 800,
      turnId: 'turn-2',
      taskIdentifier: 'task-2',
    });

    await waitFor(() => expect(mocks.bridge.completeRecording).toHaveBeenCalledWith('turn-2'));
    expect(mocks.bridge.endProcessing).toHaveBeenCalledWith('task-2');
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
      errorMessage: 'Omiro didn’t catch any words in that recording.',
    });
  });

  it('reports a transcription failure but keeps the Watch clip for relaunch recovery', async () => {
    transcribeRecording.mockRejectedValueOnce(new Error('recognizer down'));
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: '/pending/turn-3.m4a',
      uri: 'file:///pending/turn-3.m4a',
      input: 'Apple Watch microphone',
      durationMs: 500,
      turnId: 'turn-3',
      taskIdentifier: 'task-3',
    });

    await waitFor(() => expect(mocks.bridge.endProcessing).toHaveBeenCalledWith('task-3'));
    expect(mocks.bridge.completeRecording).not.toHaveBeenCalled();
    expect(mocks.bridge.setStatus.mock.calls.at(-1)?.[0]).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
    });
  });

  it('navigates to a new chat when a Watch clip arrives outside a chat', async () => {
    mocks.usePathname.mockReturnValue('/settings');
    renderHook(() => WatchBridgeProvider());
    emitRecording({
      path: '/pending/turn-4.m4a',
      uri: 'file:///pending/turn-4.m4a',
      input: 'Apple Watch microphone',
      durationMs: 900,
      turnId: 'turn-4',
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/(protected)/new-chat'));
    expect(getWatchTranscriptState()['new']).toHaveLength(1);
  });
});
