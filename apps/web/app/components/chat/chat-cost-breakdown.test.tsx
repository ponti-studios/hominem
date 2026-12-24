import '@testing-library/jest-dom/vitest';
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ChatCostDialog } from './chat-cost-breakdown';

const usage = {
  chatId: 'chat-1',
  requestCount: 3,
  succeededCount: 2,
  failedCount: 1,
  usageAvailableCount: 2,
  promptTokens: 300,
  outputTokens: 120,
  totalTokens: 420,
  totalCostUsd: 0.0125,
  lastUsedAt: '2026-12-24T18:00:00.000Z',
  byModel: [
    {
      model: 'openai/gpt-6-luna',
      requestCount: 2,
      promptTokens: 240,
      outputTokens: 90,
      totalTokens: 330,
      totalCostUsd: 0.01,
    },
    {
      model: 'anthropic/claude-test',
      requestCount: 1,
      promptTokens: 60,
      outputTokens: 30,
      totalTokens: 90,
      totalCostUsd: 0.0025,
    },
  ],
};

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderCost(chatId = 'chat-1', revision = 0) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <HonoProvider config={{ baseUrl: 'https://api.test' }} queryClient={queryClient}>
      <ChatCostDialog chatId={chatId} onOpenChange={() => {}} open revision={revision} />
    </HonoProvider>,
  );
}

describe('ChatCostDialog', () => {
  it('shows the total cost and per-model breakdown in a dialog', async () => {
    server.use(http.get('https://api.test/api/chats/chat-1/usage', () => HttpResponse.json(usage)));
    renderCost();

    const dialog = await screen.findByRole('dialog', { name: 'Conversation cost' });
    await waitFor(() => expect(within(dialog).getByText('$0.0125')).toBeDefined());
    expect(within(dialog).getByText('$0.0100')).toBeDefined();
    expect(within(dialog).getByText('$0.0025')).toBeDefined();
    expect(within(dialog).getByText('420')).toBeDefined();
    expect(within(dialog).getByText('300 in · 120 out')).toBeDefined();
    expect(within(dialog).getByText('1 failed')).toBeDefined();
    expect(within(dialog).getByText('openai/gpt-6-luna')).toBeDefined();
    expect(within(dialog).getByText('2 requests · 330 tokens')).toBeDefined();
    expect(within(dialog).getByText('anthropic/claude-test')).toBeDefined();
    expect(within(dialog).getByText('Pricing was unavailable for 1 request.')).toBeDefined();
  });

  it('explains when a conversation has no recorded usage yet', async () => {
    server.use(
      http.get('https://api.test/api/chats/chat-1/usage', () =>
        HttpResponse.json({
          ...usage,
          requestCount: 0,
          succeededCount: 0,
          failedCount: 0,
          usageAvailableCount: 0,
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          totalCostUsd: 0,
          lastUsedAt: null,
          byModel: [],
        }),
      ),
    );
    renderCost();

    const dialog = await screen.findByRole('dialog', { name: 'Conversation cost' });
    await waitFor(() => expect(within(dialog).getByText('None yet')).toBeDefined());
    expect(
      within(dialog).getByText('No AI usage recorded for this conversation yet.'),
    ).toBeDefined();
  });

  it('shows an error and retries the request', async () => {
    let attempts = 0;
    server.use(
      http.get('https://api.test/api/chats/chat-1/usage', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: 'Cost service unavailable.' }, { status: 503 });
        }
        return HttpResponse.json(usage);
      }),
    );
    renderCost();

    const dialog = await screen.findByRole('dialog', { name: 'Conversation cost' });
    await waitFor(() =>
      expect(within(dialog).getByText('Cost service unavailable.')).toBeDefined(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(within(dialog).getByText('$0.0125')).toBeDefined());
  });
});
