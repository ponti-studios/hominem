import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRpcUser } from '../../testkit/fixtures/time-block';
import { createRpcTestApp } from '../../testkit/rpc-test-app';
import { NotFoundError } from '../errors';

const mocks = vi.hoisted(() => ({
  getChatAIUsageBreakdown: vi.fn(),
}));

vi.mock('../../application/ai-usage.service', () => ({
  getChatAIUsageBreakdown: mocks.getChatAIUsageBreakdown,
}));

import { chatUsageRoutes } from './chats.$chatId.usage';

const testUser = makeRpcUser();
const chatId = '00000000-0000-4000-8000-000000000001';

function createApp(authenticated = true) {
  return createRpcTestApp(chatUsageRoutes, {
    authenticated,
    path: '/api/chats/:id',
    user: testUser,
  });
}

describe('chat usage route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getChatAIUsageBreakdown.mockResolvedValue({
      chatId,
      requestCount: 2,
      succeededCount: 1,
      failedCount: 1,
      usageAvailableCount: 1,
      promptTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      totalCostUsd: 0.0125,
      lastUsedAt: '2026-12-24T18:00:00.000Z',
      byModel: [
        {
          model: 'openai/gpt-6-luna',
          requestCount: 2,
          promptTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
          totalCostUsd: 0.0125,
        },
      ],
    });
  });

  it('returns the conversation cost breakdown for the owner', async () => {
    const response = await createApp().request(`/api/chats/${chatId}/usage`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      chatId,
      requestCount: 2,
      succeededCount: 1,
      failedCount: 1,
      usageAvailableCount: 1,
      promptTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      totalCostUsd: 0.0125,
      lastUsedAt: '2026-12-24T18:00:00.000Z',
      byModel: [
        {
          model: 'openai/gpt-6-luna',
          requestCount: 2,
          promptTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
          totalCostUsd: 0.0125,
        },
      ],
    });
    expect(mocks.getChatAIUsageBreakdown).toHaveBeenCalledWith(testUser.id, chatId);
  });

  it('rejects a missing or malformed chat id', async () => {
    const malformed = await createApp().request('/api/chats/not-a-uuid/usage');
    expect(malformed.status).toBe(400);
    expect(mocks.getChatAIUsageBreakdown).not.toHaveBeenCalled();
  });

  it('passes through chat ownership failures', async () => {
    mocks.getChatAIUsageBreakdown.mockRejectedValueOnce(new NotFoundError('Chat', { chatId }));

    const response = await createApp().request(`/api/chats/${chatId}/usage`);

    expect(response.status).toBe(404);
  });
});
