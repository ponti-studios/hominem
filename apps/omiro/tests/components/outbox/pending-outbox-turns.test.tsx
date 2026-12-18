// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { OutboxRecord } from '~/services/outbox/core/types';

vi.mock('react-native', () => ({
  Pressable: ({
    accessibilityLabel,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);

const outboxMocks = vi.hoisted(() => {
  const operations: OutboxRecord[] = [];
  return {
    operations,
    retry: vi.fn(async () => undefined),
    discard: vi.fn(async () => undefined),
  };
});

vi.mock('~/services/outbox/expo/outbox-provider', () => ({
  useOutboxOperations: () => ({
    accountId: 'account-1',
    operations: outboxMocks.operations,
    retry: outboxMocks.retry,
    discard: outboxMocks.discard,
  }),
}));

const { PendingOutboxTurns } = await import('~/components/outbox/PendingOutboxTurns');

function operation(overrides: Partial<OutboxRecord> = {}): OutboxRecord {
  return {
    id: 'op-1',
    accountId: 'account-1',
    kind: 'phone-voice-turn',
    idempotencyKey: 'gen-1',
    orderingKey: 'chat:chat-1',
    payloadVersion: 1,
    payload: {
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: 'gen-1',
      endedAt: 1_000,
    },
    state: 'in_flight',
    attempts: 1,
    nextAttemptAt: 1_000,
    leaseOwner: 'runtime-1',
    leaseExpiresAt: 2_000,
    lastError: null,
    result: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    deliveredAt: null,
    assets: [],
    ...overrides,
  };
}

describe('PendingOutboxTurns', () => {
  afterEach(() => {
    cleanup();
    outboxMocks.operations.length = 0;
    vi.clearAllMocks();
  });

  it('shows transcribing and sending states only for the matching lane', () => {
    outboxMocks.operations.push(
      operation(),
      operation({
        id: 'op-2',
        orderingKey: 'chat:chat-2',
        state: 'delivered',
      }),
    );
    const { rerender } = render(<PendingOutboxTurns orderingKey="chat:chat-1" />);

    expect(screen.getByText('Transcribing voice message…')).toBeTruthy();
    expect(screen.queryByTestId('outbox-row-op-2')).toBeNull();

    outboxMocks.operations.splice(
      0,
      1,
      operation({ payload: { transcript: 'hello', target: { kind: 'chat', chatId: 'chat-1' } } }),
    );
    rerender(<PendingOutboxTurns orderingKey="chat:chat-1" />);
    expect(screen.getByText('Sending voice message…')).toBeTruthy();
  });

  it('shows retry and discard actions for a failed turn and invokes them', () => {
    outboxMocks.operations.push(
      operation({
        state: 'needs_attention',
        lastError: 'Omiro didn’t catch any words in that recording.',
      }),
    );
    render(<PendingOutboxTurns orderingKey="chat:chat-1" />);

    expect(screen.getByText('Omiro didn’t catch any words in that recording.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('outbox-retry-op-1'));
    fireEvent.click(screen.getByTestId('outbox-discard-op-1'));

    expect(outboxMocks.retry).toHaveBeenCalledWith('op-1');
    expect(outboxMocks.discard).toHaveBeenCalledWith('op-1');
  });

  it('labels Watch operations and renders nothing when no work is pending', () => {
    const { container, rerender } = render(<PendingOutboxTurns orderingKey="new-chat" />);
    expect(container.firstChild).toBeNull();

    outboxMocks.operations.push(
      operation({
        kind: 'watch-chat-turn',
        orderingKey: 'new-chat',
        state: 'waiting_retry',
        payload: {
          turnId: 'turn-1',
          target: { kind: 'new-chat' },
          generationId: 'gen-1',
        },
      }),
      operation({ id: 'op-delivered', orderingKey: 'new-chat', state: 'delivered' }),
    );
    rerender(<PendingOutboxTurns orderingKey="new-chat" />);

    expect(screen.getByText('Waiting to retry…')).toBeTruthy();
    expect(screen.queryByTestId('outbox-row-op-delivered')).toBeNull();
  });
});
