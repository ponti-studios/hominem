import type { ChatMessageItem } from '@hominem/chat';
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { useChatMessageListScroll } = await import('~/components/chat/use-chat-message-list-scroll');

function message(id: string, role: ChatMessageItem['role']): ChatMessageItem {
  return {
    id,
    renderKey: id,
    role,
    message: id,
    createdAt: new Date().toISOString(),
    chatId: 'chat-1',
    reasoning: null,
    toolCalls: null,
    isStreaming: false,
  };
}

const layoutEvent = (height: number) => ({ nativeEvent: { layout: { height } } });

function renderPinnedSend({ rowY = 500, measureRow = true } = {}) {
  const scrollToOffset = vi.fn();
  const scrollToEnd = vi.fn();
  const messages = [message('old', 'assistant'), message('sent', 'user')];
  const hook = renderHook(
    ({ renderedMessages }) =>
      useChatMessageListScroll({ bottomInset: 80, isGenerating: true, renderedMessages }),
    { initialProps: { renderedMessages: messages } },
  );
  // Object.assign stands in for the native list with only what the hook calls.
  Object.assign(hook.result.current.listRef, {
    current: {
      getLayout: () => ({ x: 0, y: rowY, width: 400, height: 50 }),
      getFirstItemOffset: () => 0,
      getScrollResponder: () => ({ scrollToEnd }),
      scrollToOffset,
      scrollToEnd,
    },
  });
  act(() => {
    hook.result.current.onViewportLayout(layoutEvent(700));
    if (measureRow) {
      hook.result.current.onRowHeight('sent', 50);
    }
  });
  return { hook, messages, scrollToEnd, scrollToOffset };
}

describe('useChatMessageListScroll', () => {
  it('makes room below a sent message and scrolls it to the top once', () => {
    const { hook, scrollToOffset } = renderPinnedSend();

    expect(hook.result.current.spacerHeight).toBe(700 - 24 - 50);
    expect(scrollToOffset).not.toHaveBeenCalled();

    act(() => hook.result.current.onContentSizeChange(400, 1200));

    expect(scrollToOffset).toHaveBeenCalledExactlyOnceWith({ offset: 492, animated: true });
  });

  // A row that far down is not rendered, so it is never measured unless the list goes to it.
  it('goes to a message sent from far back in a chat, then pins it once measured', () => {
    const { hook, scrollToOffset } = renderPinnedSend({ rowY: 5000, measureRow: false });

    act(() => hook.result.current.onContentSizeChange(400, 6000));
    act(() => hook.result.current.onContentSizeChange(400, 6000));

    expect(scrollToOffset).toHaveBeenCalledExactlyOnceWith({ offset: 4992, animated: true });

    act(() => hook.result.current.onRowHeight('sent', 50));

    expect(scrollToOffset).toHaveBeenCalledTimes(2);
    expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 4992, animated: true });
  });

  it('does not move the list while the reply grows past the screen', () => {
    const { hook, messages, scrollToEnd, scrollToOffset } = renderPinnedSend();
    act(() => hook.result.current.onContentSizeChange(400, 1200));
    scrollToOffset.mockClear();
    scrollToEnd.mockClear();

    hook.rerender({ renderedMessages: [...messages, message('reply', 'assistant')] });
    for (const height of [100, 400, 900]) {
      act(() => {
        hook.result.current.onRowHeight('reply', height);
        hook.result.current.onContentSizeChange(400, 600 + height);
        hook.result.current.onViewportLayout(layoutEvent(400));
      });
    }

    expect(hook.result.current.spacerHeight).toBe(0);
    expect(scrollToOffset).not.toHaveBeenCalled();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });
});
