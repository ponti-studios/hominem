// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const mockChatMessagesGet = vi.fn();
const mockChatGet = vi.fn();
const mockChatsListGet = vi.fn();

vi.mock('@hominem/rpc/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hominem/rpc/react')>();
  return {
    ...actual,
    useApiClient: () => ({
      api: {
        chats: {
          $get: mockChatsListGet,
          ':id': {
            $get: mockChatGet,
            messages: {
              $get: mockChatMessagesGet,
            },
          },
        },
      },
    }),
  };
});

const { useChatMessages, useActiveChat, fetchAllChatMessages, toMessageOutput } =
  await import('~/services/chat/use-chat-messages');

const CHAT_ID = 'chat-1';

type RpcChatMessageFixture = Parameters<typeof toMessageOutput>[0];

function messageFixture(overrides: Partial<RpcChatMessageFixture> = {}): RpcChatMessageFixture {
  return {
    id: 'message-1',
    chatId: CHAT_ID,
    userId: 'user-1',
    role: 'assistant',
    content: '',
    files: null,
    toolCalls: null,
    reasoning: null,
    parentMessageId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('toMessageOutput', () => {
  it('returns null for tool messages', () => {
    expect(toMessageOutput(messageFixture({ id: 'm1', role: 'tool' }))).toBeNull();
  });

  it('maps the audio file when present', () => {
    const output = toMessageOutput(
      messageFixture({
        id: 'm1',
        content: 'hi',
        files: [{ type: 'audio', url: 'https://example.com/a.mp3', mimeType: 'audio/mpeg' }],
      }),
    );

    expect(output?.audio).toEqual({ url: 'https://example.com/a.mp3', mimeType: 'audio/mpeg' });
  });
});

describe('useChatMessages', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('fetches, converts, and drops tool messages', async () => {
    mockChatMessagesGet.mockResolvedValueOnce({
      json: async () => [
        messageFixture({ id: 'm1', role: 'user', content: 'hi' }),
        messageFixture({ id: 'm2', role: 'tool', content: 'tool output' }),
      ],
    });

    const { result } = renderHookWithQueryClient(() => useChatMessages({ chatId: CHAT_ID }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toHaveLength(1);
    expect(result.current.data?.[0]?.id).toBe('m1');
    expect(mockChatMessagesGet).toHaveBeenCalledWith({
      param: { id: CHAT_ID },
      query: { limit: '50' },
    });
  });

  it('does not fetch when chatId is empty', async () => {
    const { result } = renderHookWithQueryClient(() => useChatMessages({ chatId: '' }));

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockChatMessagesGet).not.toHaveBeenCalled();
  });

  it('surfaces a query error', async () => {
    mockChatMessagesGet.mockRejectedValueOnce(new Error('network error'));
    const { result } = renderHookWithQueryClient(() => useChatMessages({ chatId: CHAT_ID }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('network error');
  });
});

describe('fetchAllChatMessages', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loads every page and returns the whole conversation in chronological order', async () => {
    const olderPage = Array.from({ length: 50 }, (_, index) =>
      messageFixture({ id: `m${index + 1}`, content: `message ${index + 1}` }),
    );
    const newerPage = Array.from({ length: 100 }, (_, index) =>
      messageFixture({ id: `m${index + 51}`, content: `message ${index + 51}` }),
    );
    mockChatMessagesGet
      .mockResolvedValueOnce({ ok: true, json: async () => newerPage })
      .mockResolvedValueOnce({ ok: true, json: async () => olderPage });

    const messages = await fetchAllChatMessages(
      {
        api: {
          chats: {
            ':id': { messages: { $get: mockChatMessagesGet } },
          },
        },
      },
      CHAT_ID,
    );

    expect(messages).toHaveLength(150);
    expect(messages[0]?.id).toBe('m1');
    expect(messages.at(-1)?.id).toBe('m150');
    expect(mockChatMessagesGet).toHaveBeenNthCalledWith(1, {
      param: { id: CHAT_ID },
      query: { limit: '100', offset: '0' },
    });
    expect(mockChatMessagesGet).toHaveBeenNthCalledWith(2, {
      param: { id: CHAT_ID },
      query: { limit: '100', offset: '100' },
    });
  });

  it('drops tool messages and fails when the server rejects the page', async () => {
    mockChatMessagesGet.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        messageFixture({ id: 'm1', role: 'user', content: 'hi' }),
        messageFixture({ id: 'm2', role: 'tool', content: 'tool output' }),
      ],
    });
    await expect(
      fetchAllChatMessages(
        {
          api: { chats: { ':id': { messages: { $get: mockChatMessagesGet } } } },
        },
        CHAT_ID,
      ),
    ).resolves.toEqual([expect.objectContaining({ id: 'm1', message: 'hi' })]);

    mockChatMessagesGet.mockResolvedValueOnce({ ok: false, status: 500, json: async () => [] });
    await expect(
      fetchAllChatMessages(
        {
          api: { chats: { ':id': { messages: { $get: mockChatMessagesGet } } } },
        },
        CHAT_ID,
      ),
    ).rejects.toThrow('Could not load the chat history for export.');
  });
});

describe('useActiveChat', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('fetches a chat by id and strips the messages field', async () => {
    mockChatGet.mockResolvedValueOnce({
      json: async () => ({ id: CHAT_ID, title: 'A chat', messages: [{ id: 'm1' }] }),
    });

    const { result } = renderHookWithQueryClient(() => useActiveChat(CHAT_ID));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ id: CHAT_ID, title: 'A chat' });
  });

  it('does not fetch when chatId is null', () => {
    const { result } = renderHookWithQueryClient(() => useActiveChat(null));

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockChatGet).not.toHaveBeenCalled();
    expect(mockChatsListGet).not.toHaveBeenCalled();
  });
});
