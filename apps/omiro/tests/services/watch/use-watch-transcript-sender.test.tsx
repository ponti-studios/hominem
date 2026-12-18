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

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('useWatchTranscriptSender', () => {
  beforeEach(() => {
    resetWatchTranscriptsForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetWatchTranscriptsForTests();
  });

  it('keeps the queue entry and Watch clip until the send succeeds', async () => {
    let resolveSend: (() => void) | undefined;
    const send = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSend = resolve;
        }),
    );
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
    expect(getWatchTranscriptState()['chat-1']).toHaveLength(1);
    expect(bridge.completeRecording).not.toHaveBeenCalled();

    await act(async () => {
      resolveSend?.();
    });

    await waitFor(() => expect(bridge.completeRecording).toHaveBeenCalledWith('turn-1'));
    expect(getWatchTranscriptState()['chat-1']).toBeUndefined();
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

  it('retains the clip on failure, retries after backoff, and completes after success', async () => {
    vi.useFakeTimers();
    const send = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    renderHook(() => useWatchTranscriptSender('chat-1', send));

    act(() => {
      enqueueWatchTranscript('chat-1', {
        id: 'entry-3',
        turnId: 'turn-3',
        transcript: 'retry me',
        taskIdentifier: 'task-3',
      });
    });
    await flush();

    expect(send).toHaveBeenCalledTimes(1);
    expect(bridge.completeRecording).not.toHaveBeenCalled();
    expect(bridge.endProcessing).not.toHaveBeenCalled();
    expect(getWatchTranscriptState()['chat-1']).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flush();

    expect(send).toHaveBeenCalledTimes(2);
    expect(getWatchTranscriptState()['chat-1']).toBeUndefined();
    expect(bridge.completeRecording).toHaveBeenCalledWith('turn-3');
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-3');
  });

  it('stops retrying after max attempts while keeping the clip and queue entry', async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => {
      throw new Error('still offline');
    });
    const onFailure = vi.fn();
    renderHook(() => useWatchTranscriptSender('new', send, onFailure));

    act(() => {
      enqueueWatchTranscript('new', {
        id: 'entry-4',
        turnId: 'turn-4',
        transcript: 'failed send',
        taskIdentifier: 'task-4',
      });
    });
    await flush();

    for (const delay of [1_000, 2_000, 4_000, 8_000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(delay);
      });
      await flush();
    }

    expect(send).toHaveBeenCalledTimes(5);
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(bridge.completeRecording).not.toHaveBeenCalled();
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-4');
    expect(getWatchTranscriptState()['new']).toHaveLength(1);
  });

  it('does not schedule a retry after unmount and leaves the clip durable', async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => {
      throw new Error('offline');
    });
    const { unmount } = renderHook(() => useWatchTranscriptSender('chat-1', send));

    act(() => {
      enqueueWatchTranscript('chat-1', {
        id: 'entry-5',
        turnId: 'turn-5',
        transcript: 'left pending',
      });
    });
    await flush();
    expect(send).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(bridge.completeRecording).not.toHaveBeenCalled();
    expect(getWatchTranscriptState()['chat-1']).toHaveLength(1);
  });
});
