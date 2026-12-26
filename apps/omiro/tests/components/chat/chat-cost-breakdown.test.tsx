// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  ActivityIndicator: () => <span data-testid="activity-indicator" />,
  Text: ({
    children,
    testID,
    accessibilityRole,
  }: {
    children: React.ReactNode;
    testID?: string;
    accessibilityRole?: string;
  }) => (
    <span data-testid={testID} role={accessibilityRole}>
      {children}
    </span>
  ),
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('~/components/theme', async () => ({
  ...(await import('../../mocks/theme')).themeModuleMock,
  hairline: 1,
}));
vi.mock('~/components/ui/button', () => ({
  Button: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress} type="button">
      {label}
    </button>
  ),
}));

const mockUseChatCost = vi.fn();
vi.mock('~/services/chat/use-chat-cost', () => ({
  useChatCost: (chatId: string) => mockUseChatCost(chatId),
}));

const { ChatCostBreakdown } = await import('~/components/chat/chat-cost-breakdown');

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
      model: null,
      requestCount: 1,
      promptTokens: 60,
      outputTokens: 30,
      totalTokens: 90,
      totalCostUsd: 0.0025,
    },
  ],
};

describe('ChatCostBreakdown', () => {
  beforeEach(() => {
    mockUseChatCost.mockReset();
  });

  it('shows the conversation totals and per-model breakdown', () => {
    mockUseChatCost.mockReturnValue({ data: usage, isError: false, isPending: false });
    render(<ChatCostBreakdown chatId="chat-1" />);

    expect(mockUseChatCost).toHaveBeenCalledWith('chat-1');
    expect(screen.getByTestId('chat-cost-total').textContent).toBe('$0.0125');
    expect(screen.getByText('420 tokens · 3 requests')).toBeTruthy();
    expect(screen.getByText('300 in · 120 out')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
    expect(screen.getByText('openai/gpt-6-luna')).toBeTruthy();
    expect(screen.getByText('2 requests · 330 tokens')).toBeTruthy();
    expect(screen.getByText('Unknown model')).toBeTruthy();
    expect(screen.getByText('$0.0100')).toBeTruthy();
    expect(screen.getByText('Pricing was unavailable for 1 request.')).toBeTruthy();
  });

  it('explains when a conversation has no recorded usage yet', () => {
    mockUseChatCost.mockReturnValue({
      data: {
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
      },
      isError: false,
      isPending: false,
    });
    render(<ChatCostBreakdown chatId="chat-1" />);

    expect(screen.getByTestId('chat-cost-total').textContent).toBe('$0.00');
    expect(screen.getByText('None yet')).toBeTruthy();
    expect(screen.getByText('No AI usage recorded for this conversation yet.')).toBeTruthy();
  });

  it('shows loading and retries after an error', () => {
    mockUseChatCost.mockReturnValueOnce({ isPending: true });
    const { rerender } = render(<ChatCostBreakdown chatId="chat-1" />);
    expect(screen.getByTestId('chat-cost-loading')).toBeTruthy();

    const refetch = vi.fn().mockResolvedValue(undefined);
    mockUseChatCost.mockReturnValueOnce({ isError: true, isPending: false, refetch });
    rerender(<ChatCostBreakdown chatId="chat-1" />);
    expect(screen.getByRole('alert').textContent).toBe('Could not load conversation cost.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
