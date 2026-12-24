// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const mockGet = vi.fn();

vi.mock('@hominem/rpc/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/rpc/react')>()),
  useApiClient: () => ({
    api: {
      chats: {
        ':id': {
          usage: {
            $get: mockGet,
          },
        },
      },
    },
  }),
}));

const { useChatCost } = await import('~/services/chat/use-chat-cost');

describe('useChatCost', () => {
  it('fetches and returns the conversation cost breakdown', async () => {
    const breakdown = {
      chatId: 'chat-1',
      requestCount: 1,
      succeededCount: 1,
      failedCount: 0,
      usageAvailableCount: 1,
      promptTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
      totalCostUsd: 0.01,
      lastUsedAt: '2026-12-24T18:00:00.000Z',
      byModel: [
        {
          model: 'openai/gpt-6-luna',
          requestCount: 1,
          promptTokens: 10,
          outputTokens: 5,
          totalTokens: 15,
          totalCostUsd: 0.01,
        },
      ],
    };
    mockGet.mockResolvedValueOnce({ json: async () => breakdown });

    const { result } = renderHookWithQueryClient(() => useChatCost('chat-1'));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith({ param: { id: 'chat-1' } });
    expect(result.current.data).toEqual(breakdown);
  });

  it('surfaces an error when the request fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('server error'));

    const { result } = renderHookWithQueryClient(() => useChatCost('chat-1'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(Error);
  });
});
