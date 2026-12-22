import type { ChatMessageItem } from '@hominem/chat';
import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const FOLLOW_BOTTOM_DISTANCE = 120;
const JUMP_PILL_DISTANCE = 600;
const ITEM_SEPARATOR_HEIGHT = 20;
const FOOTER_HEIGHT = 24;
const PIN_TOP_GAP = 8;

const keyOf = (message: ChatMessageItem) => message.renderKey ?? message.id;

/**
 * A sent message is scrolled to the top of the list once, and the list never moves by itself after
 * that. The reply grows downwards into a spacer that is part of the content, so there is always
 * enough to scroll to and nothing has to be corrected afterwards.
 */
export function useChatMessageListScroll({
  bottomInset,
  isGenerating,
  renderedMessages,
}: {
  bottomInset: number;
  isGenerating: boolean;
  renderedMessages: ChatMessageItem[];
}) {
  const listRef = useRef<FlashListRef<ChatMessageItem> | null>(null);
  const [settled, setSettled] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [spacerHeight, setSpacerHeight] = useState(0);

  const messagesRef = useRef(renderedMessages);
  const bottomInsetRef = useRef(bottomInset);
  const pinnedKeyRef = useRef<string | null>(null);
  const needsPinScrollRef = useRef(false);
  const approachedPinRef = useRef(false);
  const spacerRef = useRef(0);
  const rowHeightsRef = useRef(new Map<string, number>());
  const footerHeightRef = useRef(0);
  const viewportHeightRef = useRef(0);
  // The keyboard only ever makes the list shorter, so a spacer sized for the tallest the list has
  // been stays long enough while the keyboard opens and closes.
  const tallestViewportRef = useRef(0);
  const contentHeightRef = useRef(0);
  const offsetRef = useRef(0);
  const followingBottomRef = useRef(true);
  const settleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const distanceFromEnd = useCallback(
    () =>
      contentHeightRef.current -
      spacerRef.current +
      bottomInsetRef.current -
      viewportHeightRef.current -
      offsetRef.current,
    [],
  );

  const updateSpacer = useCallback(() => {
    const messages = messagesRef.current;
    const pinnedIndex = messages.findIndex((message) => keyOf(message) === pinnedKeyRef.current);
    let next = 0;
    if (pinnedIndex >= 0) {
      let turnHeight = FOOTER_HEIGHT + footerHeightRef.current;
      for (const [index, message] of messages.slice(pinnedIndex).entries()) {
        turnHeight += rowHeightsRef.current.get(keyOf(message)) ?? 0;
        turnHeight += index > 0 ? ITEM_SEPARATOR_HEIGHT : 0;
      }
      next = Math.max(0, Math.round(tallestViewportRef.current - turnHeight));
    }
    if (next !== spacerRef.current) {
      spacerRef.current = next;
      setSpacerHeight(next);
    }
  }, []);

  const scrollToPinnedMessage = useCallback(() => {
    const list = listRef.current;
    const key = pinnedKeyRef.current;
    if (!needsPinScrollRef.current || !list || !key) {
      return;
    }
    const index = messagesRef.current.findIndex((message) => keyOf(message) === key);
    const layout = index < 0 ? undefined : list.getLayout(index);
    if (!layout || viewportHeightRef.current <= 0) {
      return;
    }
    const offset = Math.max(0, layout.y + list.getFirstItemOffset() - PIN_TOP_GAP);
    // A row far below the screen is not rendered, so it is never measured. Go to where the list
    // expects it, and pin it exactly once it has rendered there.
    if (!rowHeightsRef.current.has(key)) {
      if (!approachedPinRef.current && offset > offsetRef.current + viewportHeightRef.current) {
        approachedPinRef.current = true;
        list.scrollToOffset({ offset, animated: true });
      }
      return;
    }
    const maxOffset = contentHeightRef.current + bottomInsetRef.current - viewportHeightRef.current;
    // Wait until the spacer has been laid out; scrolling earlier would stop short.
    if (offset > 0 && maxOffset < offset) {
      return;
    }
    needsPinScrollRef.current = false;
    list.scrollToOffset({ offset, animated: true });
  }, []);

  const measured = useCallback(() => {
    updateSpacer();
    scrollToPinnedMessage();
    setShowJump(distanceFromEnd() > JUMP_PILL_DISTANCE);
  }, [updateSpacer, scrollToPinnedMessage, distanceFromEnd]);

  // Only the refs: a change to the messages changes the content size or a row height, which
  // measures again.
  useEffect(() => {
    messagesRef.current = renderedMessages;
    bottomInsetRef.current = bottomInset;
  }, [renderedMessages, bottomInset]);

  const lastPinnedKeyRef = useRef<string | null>(null);
  const onNewUserMessage = useCallback(
    (key: string) => {
      if (lastPinnedKeyRef.current === key) {
        return;
      }
      lastPinnedKeyRef.current = key;
      pinnedKeyRef.current = key;
      needsPinScrollRef.current = true;
      approachedPinRef.current = false;
      followingBottomRef.current = false;
      setPinnedKey(key);
      measured();
    },
    [measured],
  );

  useEffect(() => {
    if (!isGenerating) {
      return;
    }
    const last = renderedMessages.at(-1);
    const beforeLast = renderedMessages.at(-2);
    const answered =
      last?.role === 'user'
        ? last
        : last?.isStreaming && beforeLast?.role === 'user'
          ? beforeLast
          : null;
    if (answered) {
      onNewUserMessage(keyOf(answered));
    }
  }, [isGenerating, renderedMessages, onNewUserMessage]);

  const scrollToExactEnd = useCallback(() => {
    const scroller = listRef.current?.getScrollResponder();
    if (scroller) {
      scroller.scrollToEnd({ animated: false });
    } else {
      listRef.current?.scrollToEnd({ animated: false });
    }
  }, []);

  // A chat opens at its latest message. Rows are measured over several frames, so keep to the end
  // until the content stops changing.
  const pinToBottomUntilStable = useCallback(() => {
    if (pinnedKeyRef.current || settled) {
      return;
    }
    scrollToExactEnd();
    if (settleTimeoutRef.current) {
      clearTimeout(settleTimeoutRef.current);
    }
    settleTimeoutRef.current = setTimeout(() => setSettled(true), 150);
  }, [settled, scrollToExactEnd]);

  useEffect(() => {
    if (renderedMessages.length === 0 || settled) {
      return;
    }
    const timeout = setTimeout(() => setSettled(true), 800);
    return () => clearTimeout(timeout);
  }, [renderedMessages.length, settled]);

  useEffect(
    () => () => {
      if (settleTimeoutRef.current) {
        clearTimeout(settleTimeoutRef.current);
      }
    },
    [],
  );

  const onContentSizeChange = useCallback(
    (_width: number, height: number) => {
      contentHeightRef.current = height;
      pinToBottomUntilStable();
      measured();
    },
    [pinToBottomUntilStable, measured],
  );
  const onViewportLayout = useCallback(
    (event: { nativeEvent: { layout: { height: number } } }) => {
      viewportHeightRef.current = event.nativeEvent.layout.height;
      tallestViewportRef.current = Math.max(tallestViewportRef.current, viewportHeightRef.current);
      // The keyboard opening must not cover the latest message of a chat being read at its end.
      if (!pinnedKeyRef.current && followingBottomRef.current) {
        scrollToExactEnd();
      }
      measured();
    },
    [scrollToExactEnd, measured],
  );
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize } = event.nativeEvent;
      offsetRef.current = contentOffset.y;
      contentHeightRef.current = contentSize.height;
      followingBottomRef.current = distanceFromEnd() < FOLLOW_BOTTOM_DISTANCE;
      setShowJump(distanceFromEnd() > JUMP_PILL_DISTANCE);
    },
    [distanceFromEnd],
  );
  const onScrollBeginDrag = useCallback(() => {
    needsPinScrollRef.current = false;
  }, []);

  // The end of the messages, not of the content: the spacer below them is empty.
  const jumpToLatest = useCallback(() => {
    setShowJump(false);
    const list = listRef.current;
    if (!list) {
      return;
    }
    const last = list.getLayout(messagesRef.current.length - 1);
    if (!last) {
      list.scrollToEnd({ animated: true });
      return;
    }
    const messagesEnd =
      last.y + last.height + list.getFirstItemOffset() + footerHeightRef.current + FOOTER_HEIGHT;
    list.scrollToOffset({
      offset: Math.max(0, messagesEnd + bottomInsetRef.current - viewportHeightRef.current),
      animated: true,
    });
  }, []);

  const onRowHeight = useCallback(
    (key: string, height: number) => {
      if (rowHeightsRef.current.get(key) === height) {
        return;
      }
      rowHeightsRef.current.set(key, height);
      measured();
    },
    [measured],
  );
  const onRowLayout = useCallback(
    (key: string, event: LayoutChangeEvent) => onRowHeight(key, event.nativeEvent.layout.height),
    [onRowHeight],
  );
  const onFooterLayout = useCallback(
    (event: LayoutChangeEvent) => {
      footerHeightRef.current = event.nativeEvent.layout.height;
      measured();
    },
    [measured],
  );

  return {
    isVisible: settled || pinnedKey !== null,
    jumpToLatest,
    listRef,
    onContentSizeChange,
    onFooterLayout,
    onNewUserMessage,
    onRowHeight,
    onRowLayout,
    onScroll,
    onScrollBeginDrag,
    onViewportLayout,
    pinToBottomUntilStable,
    showJump,
    spacerHeight,
  };
}
