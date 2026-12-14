// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state: { handler: ((ended: unknown) => void) | null } = { handler: null };
  return {
    state,
    reportSpeechHeard: vi.fn(),
    removeHandler: vi.fn(),
    warn: vi.fn(),
    invalidateQueries: vi.fn(),
  };
});

vi.mock('@tanstack/react-query', () => {
  const client = { invalidateQueries: mocks.invalidateQueries };
  return { useQueryClient: () => client };
});
vi.mock('~/services/notes/query-keys', () => ({
  chatKeys: { messages: (chatId: string) => ['chat-messages', chatId] },
}));
vi.mock('@hominem/chat/client', () => ({
  ChatClient: class {
    reportSpeechHeard = mocks.reportSpeechHeard;
  },
}));
vi.mock('@hominem/chat/transport/xhr', () => ({ xhrChatTransport: () => ({}) }));
vi.mock('@hominem/telemetry', () => ({
  logger: { warn: mocks.warn, error: vi.fn(), info: vi.fn() },
}));
vi.mock('~/constants', () => ({ API_BASE_URL: 'http://localhost:4040' }));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ getAuthHeaders: async () => ({}) }),
}));
vi.mock('~/components/media/audio-playback.service', () => ({
  setSpeechEndedHandler: (handler: (ended: unknown) => void) => {
    mocks.state.handler = handler;
    return mocks.removeHandler;
  },
}));

const { useSpeechHeardReporter } = await import('~/services/chat/use-speech-heard-reporter');

const ended = {
  generationId: 'gen-1',
  chatId: 'chat-1',
  report: { generatedClips: 3, heardClips: 3, heardToEnd: true, reason: 'finished' },
};

const ok = (status = 200) => ({ ok: status >= 200 && status < 300, status });

describe('reporting what was heard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.state.handler = null;
    mocks.reportSpeechHeard.mockReset();
    mocks.removeHandler.mockReset();
    mocks.warn.mockReset();
    mocks.invalidateQueries.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the report for the reply to its chat', async () => {
    mocks.reportSpeechHeard.mockResolvedValue(ok());
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.(ended);
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.reportSpeechHeard).toHaveBeenCalledExactlyOnceWith(ended);
  });

  it('reads the chat again once the audio of a fully heard reply is stored', async () => {
    mocks.reportSpeechHeard.mockResolvedValue(ok());
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.(ended);
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.invalidateQueries).toHaveBeenCalledExactlyOnceWith({
      queryKey: ['chat-messages', 'chat-1'],
    });
  });

  it.each([
    ['the reply was stopped early', ok(), { heardToEnd: false, reason: 'stopped' }],
    ['the server has not stored it yet', ok(202), {}],
    ['the server no longer has the reply', ok(404), {}],
  ])('leaves the chat alone when %s', async (_, response, change) => {
    mocks.reportSpeechHeard.mockResolvedValue(response);
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.({ ...ended, report: { ...ended.report, ...change } });
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
  });

  it('tries once more after a failure, then gives up quietly', async () => {
    mocks.reportSpeechHeard.mockRejectedValue(new Error('offline'));
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.(ended);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.reportSpeechHeard).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(mocks.reportSpeechHeard).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.reportSpeechHeard).toHaveBeenCalledTimes(2);
    expect(mocks.warn).toHaveBeenCalledOnce();
  });

  it('retries a server error, and succeeds on the second try', async () => {
    mocks.reportSpeechHeard.mockResolvedValueOnce(ok(503)).mockResolvedValueOnce(ok());
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.(ended);
    await vi.advanceTimersByTimeAsync(2_000);

    expect(mocks.reportSpeechHeard).toHaveBeenCalledTimes(2);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it('does not retry a reply the server no longer has', async () => {
    mocks.reportSpeechHeard.mockResolvedValue(ok(404));
    renderHook(() => useSpeechHeardReporter());

    mocks.state.handler?.(ended);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(mocks.reportSpeechHeard).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the app root goes away', () => {
    const { unmount } = renderHook(() => useSpeechHeardReporter());
    unmount();
    expect(mocks.removeHandler).toHaveBeenCalledOnce();
  });
});
