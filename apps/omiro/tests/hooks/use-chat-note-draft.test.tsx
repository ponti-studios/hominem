// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CHAT_NOTE_INSTRUCTION } from '~/components/chat/build-note-draft';
import { readChatNoteSeed, setChatNoteSeed } from '~/services/notes/chat-note-seed';

const generate = vi.fn();
vi.mock('~/services/notes/use-generate-note', () => ({
  useGenerateNote: () => ({ generate, isGenerating: false }),
}));

const { useChatNoteDraft } = await import('~/hooks/use-chat-note-draft');

const seed = { transcript: 'user: hi\n\nassistant: hello', title: 'Hello' };

afterEach(() => {
  vi.clearAllMocks();
  setChatNoteSeed(seed);
});

describe('useChatNoteDraft', () => {
  it('does nothing without a seed', () => {
    const onDraft = vi.fn();
    const { result } = renderHook(() => useChatNoteDraft(null, onDraft));
    expect(result.current.phase).toBe('idle');
    expect(generate).not.toHaveBeenCalled();
  });

  it('writes a summary from the transcript, hands it over, and clears the seed', async () => {
    generate.mockResolvedValue('A short summary.');
    setChatNoteSeed(seed);
    const onDraft = vi.fn();
    const { result } = renderHook(() => useChatNoteDraft(seed, onDraft));
    expect(result.current.phase).toBe('writing');
    await waitFor(() => expect(onDraft).toHaveBeenCalledWith('A short summary.'));
    expect(generate).toHaveBeenCalledOnce();
    expect(generate).toHaveBeenCalledWith({
      transcript: seed.transcript,
      instruction: CHAT_NOTE_INSTRUCTION,
    });
    expect(result.current.phase).toBe('idle');
    expect(readChatNoteSeed()).toBeNull();
  });

  it('shows the error and retries', async () => {
    generate
      .mockRejectedValueOnce(new Error('Model unavailable'))
      .mockResolvedValueOnce('Second try.');
    const onDraft = vi.fn();
    const { result } = renderHook(() => useChatNoteDraft(seed, onDraft));
    await waitFor(() => expect(result.current.phase).toBe('error'));
    expect(result.current.error).toBe('Model unavailable');
    expect(onDraft).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.retry();
    });
    expect(onDraft).toHaveBeenCalledWith('Second try.');
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('drops the draft if the editor was left before it came back', async () => {
    let resolve: (text: string) => void = () => {};
    generate.mockReturnValue(new Promise<string>((r) => (resolve = r)));
    const onDraft = vi.fn();
    const { unmount } = renderHook(() => useChatNoteDraft(seed, onDraft));
    unmount();
    await act(async () => resolve('Too late.'));
    expect(onDraft).not.toHaveBeenCalled();
  });
});
