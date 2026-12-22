import type { ChatMessageItem } from '@hominem/chat';
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { LayoutChangeEvent } from 'react-native';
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

const layoutEvent = (height: number) =>
  ({ nativeEvent: { layout: { height } } }) as LayoutChangeEvent;

function renderPinnedSend() {
  const scrollToOffset = vi.fn();
  const scrollToEnd = vi.fn();
  const messages = [message('old', 'assistant'), message('sent', 'user')];
  const hook = renderHook(
    ({ renderedMessages }) =>
      useChatMessageListScroll({ bottomInset: 80, isGenerating: true, renderedMessages }),
    { initialProps: { renderedMessages: messages } },
  );
  hook.result.current.listRef.current = {
    getLayout: () => ({ x: 0, y: 500, width: 400, height: 50 }),
    getFirstItemOffset: () => 0,
    getScrollResponder: () => ({ scrollToEnd }),
    scrollToOffset,
    scrollToEnd,
  } as unknown as NonNullable<typeof hook.result.current.listRef.current>;
  act(() => {
    hook.result.current.onViewportLayout(layoutEvent(700));
    hook.result.current.onRowHeight('sent', 50);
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
