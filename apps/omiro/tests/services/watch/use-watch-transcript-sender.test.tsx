// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({
  completeRecording: vi.fn(),
  endProcessing: vi.fn(),
}));

vi.mock('~/modules/watch-bridge', () => ({
  default: bridge,
}));

vi.mock('@hominem/telemetry', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { useWatchTranscriptSender } = await import('~/services/watch/use-watch-transcript-sender');
const { enqueueWatchTranscript, getWatchTranscriptState, resetWatchTranscriptsForTests } =
  await import('~/services/watch/watch-transcript-store');

describe('useWatchTranscriptSender', () => {
  beforeEach(() => {
    resetWatchTranscriptsForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    resetWatchTranscriptsForTests();
  });

  it('sends queued transcripts for its target exactly once and releases the Watch clip after settle', async () => {
    const send = vi.fn(async () => undefined);
    renderHook(() => useWatchTranscriptSender('chat-1', send));

    act(() => {
      enqueueWatchTranscript('chat-1', {
        id: 'entry-1',
        turnId: 'turn-1',
        transcript: 'hello',
        taskIdentifier: 'task-1',
      });
    });

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'entry-1',
        turnId: 'turn-1',
        transcript: 'hello',
      }),
    );
    expect(getWatchTranscriptState()['chat-1']).toBeUndefined();
    await waitFor(() => expect(bridge.completeRecording).toHaveBeenCalledWith('turn-1'));
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-1');
  });

  it('leaves transcripts for other targets alone', async () => {
    const send = vi.fn(async () => undefined);
    renderHook(() => useWatchTranscriptSender('chat-1', send));

    act(() => {
      enqueueWatchTranscript('chat-2', {
        id: 'entry-2',
        turnId: 'turn-2',
        transcript: 'elsewhere',
      });
    });

    expect(send).not.toHaveBeenCalled();
    expect(getWatchTranscriptState()['chat-2']).toHaveLength(1);
  });

  it('releases the clip even when the send path fails', async () => {
    const send = vi.fn(async () => {
      throw new Error('offline');
    });
    renderHook(() => useWatchTranscriptSender('new', send));

    act(() => {
      enqueueWatchTranscript('new', {
        id: 'entry-3',
        turnId: 'turn-3',
        transcript: 'failed send',
        taskIdentifier: 'task-3',
      });
    });

    await waitFor(() => expect(bridge.completeRecording).toHaveBeenCalledWith('turn-3'));
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-3');
  });
});
