import { beforeEach, describe, expect, it, vi } from 'vitest';

const readLastThread = vi.fn();

vi.mock('~/services/navigation/launch-state', () => ({
  readLastThread: (...args: unknown[]) => readLastThread(...args),
}));

const { NEW_WATCH_CONVERSATION_ID, isNewChatPath, watchChatIdFromPath, watchTranscriptTarget } =
  await import('~/services/watch/watch-activity');

describe('watch activity routes', () => {
  beforeEach(() => {
    readLastThread.mockReset();
    readLastThread.mockReturnValue(null);
  });

  it('extracts a decoded chat id, with or without the protected group', () => {
    expect(watchChatIdFromPath('/chats/chat-1')).toBe('chat-1');
    expect(watchChatIdFromPath('/(protected)/chats/chat%201')).toBe('chat 1');
    expect(watchChatIdFromPath('/chats/chat-1/more')).toBe('chat-1');
    expect(watchChatIdFromPath('/chats/archived')).toBeNull();
    expect(watchChatIdFromPath('/new-chat')).toBeNull();
  });

  it('recognises the new chat path', () => {
    expect(isNewChatPath('/new-chat')).toBe(true);
    expect(isNewChatPath('/(protected)/new-chat')).toBe(true);
    expect(isNewChatPath('/(protected)/new-chat/')).toBe(true);
    expect(isNewChatPath('/chats/c1')).toBe(false);
  });

  it('routes transcripts to the open chat, then new chat, then the last chat', () => {
    expect(NEW_WATCH_CONVERSATION_ID).toBe('__new__');
    expect(watchTranscriptTarget('/chats/c1')).toBe('c1');
    expect(watchTranscriptTarget('/new-chat')).toBe('new');

    readLastThread.mockReturnValue({ kind: 'chat', id: 'last-chat' });
    expect(watchTranscriptTarget('/settings')).toBe('last-chat');

    readLastThread.mockReturnValue({ kind: 'note', id: 'note-1' });
    expect(watchTranscriptTarget('/settings')).toBe('new');
  });
});
