// @vitest-environment jsdom

import { act, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

type RefreshControlElement = ReactElement<{ refreshing: boolean; onRefresh: () => void }>;

const list = vi.hoisted(() => {
  const captured: { refreshControl?: RefreshControlElement } = {};
  return captured;
});

vi.mock('~/components/chat', () => ({
  ChatMessageList: (props: { refreshControl: RefreshControlElement }) => {
    list.refreshControl = props.refreshControl;
    return null;
  },
}));
vi.mock('~/components/ui/EmptyState', () => ({ EmptyState: () => null }));

const { ChatScreenMessageList } = await import('~/components/inbox/ChatScreenMessageList');

describe('ChatScreenMessageList', () => {
  it('shows the refresh spinner only while a pull is in flight', async () => {
    let finish = () => {};
    const refetchMessages = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(
      <ChatScreenMessageList
        status={{ phase: 'ready', error: null }}
        refetchMessages={refetchMessages}
        onGoBack={vi.fn()}
        search={{
          displayMessages: [],
          showSearch: false,
          searchQuery: '',
          isSearching: false,
          searchInputRef: { current: null },
          handleOpenSearch: vi.fn(),
          handleCloseSearch: vi.fn(),
          handleSearchQueryChange: vi.fn(),
        }}
        showDebug={false}
        onEdit={vi.fn()}
        onRegenerate={vi.fn()}
        onRetry={vi.fn()}
        generation={null}
        bottomInset={0}
      />,
    );
    expect(list.refreshControl?.props.refreshing).toBe(false);

    act(() => list.refreshControl?.props.onRefresh());
    expect(list.refreshControl?.props.refreshing).toBe(true);

    await act(async () => finish());
    expect(list.refreshControl?.props.refreshing).toBe(false);
  });
});
