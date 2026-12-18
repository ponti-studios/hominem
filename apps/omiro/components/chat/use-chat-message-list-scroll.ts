import type { ChatMessageItem } from '@hominem/chat';
import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const FOLLOW_BOTTOM_DISTANCE = 120;
const JUMP_PILL_DISTANCE = 600;
const ITEM_SEPARATOR_HEIGHT = 20;
const FOOTER_HEIGHT = 24;

export function useChatMessageListScroll({
  bottomInset,
  isGenerating,
  renderedMessages,
  topInset,
}: {
  bottomInset: number;
  isGenerating: boolean;
  renderedMessages: ChatMessageItem[];
  topInset: number;
}) {
  const footerHeightRef = useRef(0);
  const [settled, setSettled] = useState(false);
  const listRef = useRef<FlashListRef<ChatMessageItem> | null>(null);

  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  const [blank, setBlank] = useState(0);
  const anchorKeyRef = useRef<string | null>(null);
  const blankRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const rowHeightsRef = useRef(new Map<string, number>());
  const needsAnchorScrollRef = useRef(false);
  const anchorDetachedRef = useRef(false);
  const verifyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderedMessagesRef = useRef<ChatMessageItem[]>(renderedMessages);
  useEffect(() => {
    renderedMessagesRef.current = renderedMessages;
  }, [renderedMessages]);
  const followingBottomRef = useRef(true);

  const recomputeBlank = useCallback(() => {
    const key = anchorKeyRef.current;
    if (!key) {
      return;
    }
    const messages = renderedMessagesRef.current;
    const anchorIndex = messages.findIndex((message) => (message.renderKey ?? message.id) === key);
    const viewport = viewportHeightRef.current;
    if (anchorIndex < 0 || viewport <= 0) {
      return;
    }
    let below = FOOTER_HEIGHT + footerHeightRef.current + bottomInset;
    for (let index = anchorIndex; index < messages.length; index++) {
      const message = messages[index];
      if (!message) {
        continue;
      }
      below += rowHeightsRef.current.get(message.renderKey ?? message.id) ?? 0;
      if (index > anchorIndex) {
        below += ITEM_SEPARATOR_HEIGHT;
      }
    }
    const next = Math.max(0, Math.round(viewport - topInset - below));
    if (next !== blankRef.current) {
      blankRef.current = next;
      setBlank(next);
    }
    if (next === 0 && !needsAnchorScrollRef.current) {
      anchorKeyRef.current = null;
      setAnchorKey(null);
      followingBottomRef.current = true;
    }
  }, [topInset, bottomInset]);

  const scrollToAnchor = useCallback(() => {
    const key = anchorKeyRef.current;
    if (!key) {
      return;
    }
    listRef.current?.getScrollResponder()?.scrollToEnd({ animated: true });
    if (verifyTimeoutRef.current) {
      clearTimeout(verifyTimeoutRef.current);
    }
    let attempts = 0;
    const verify = () => {
      if (anchorKeyRef.current !== key || attempts++ >= 3) {
        return;
      }
      listRef.current?.getScrollResponder()?.scrollToEnd({ animated: true });
      verifyTimeoutRef.current = setTimeout(verify, 300);
    };
    verifyTimeoutRef.current = setTimeout(verify, 400);
  }, []);

  const lastAnchoredKeyRef = useRef<string | null>(null);
  const onNewUserMessage = useCallback((key: string) => {
    if (lastAnchoredKeyRef.current === key) {
      return;
    }
    lastAnchoredKeyRef.current = key;
    anchorKeyRef.current = key;
    needsAnchorScrollRef.current = true;
    anchorDetachedRef.current = false;
    followingBottomRef.current = false;
    setAnchorKey(key);
  }, []);

  const settleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showJump, setShowJump] = useState(false);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distance = contentSize.height - layoutMeasurement.height - contentOffset.y;
    followingBottomRef.current = distance < FOLLOW_BOTTOM_DISTANCE;
    setShowJump(distance > JUMP_PILL_DISTANCE);
  }, []);
  const jumpToLatest = useCallback(() => {
    setShowJump(false);
    if (anchorKeyRef.current) {
      scrollToAnchor();
      return;
    }
    followingBottomRef.current = true;
    listRef.current?.scrollToEnd({ animated: true });
  }, [scrollToAnchor]);
  const scrollToExactEnd = useCallback(() => {
    const scroller = listRef.current?.getScrollResponder();
    if (scroller) {
      scroller.scrollToEnd({ animated: false });
    } else {
      listRef.current?.scrollToEnd({ animated: false });
    }
  }, []);
  const pinToBottomUntilStable = useCallback(() => {
    if (anchorKeyRef.current) {
      recomputeBlank();
      return;
    }
    if (settled) {
      if (followingBottomRef.current) {
        scrollToExactEnd();
      }
      return;
    }
    scrollToExactEnd();
    if (settleTimeoutRef.current) {
      clearTimeout(settleTimeoutRef.current);
    }
    settleTimeoutRef.current = setTimeout(() => setSettled(true), 150);
  }, [settled, scrollToExactEnd, recomputeBlank]);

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
      onNewUserMessage(answered.renderKey ?? answered.id);
    }
  }, [isGenerating, renderedMessages, onNewUserMessage]);

  useEffect(() => {
    if (!anchorKey || blank <= 0) {
      return;
    }
    if (needsAnchorScrollRef.current) {
      needsAnchorScrollRef.current = false;
      requestAnimationFrame(scrollToAnchor);
      return;
    }
    if (!anchorDetachedRef.current) {
      requestAnimationFrame(() =>
        listRef.current?.getScrollResponder()?.scrollToEnd({ animated: false }),
      );
    }
  }, [anchorKey, blank, scrollToAnchor]);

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
      if (verifyTimeoutRef.current) {
        clearTimeout(verifyTimeoutRef.current);
      }
    },
    [],
  );

  const onRowHeight = useCallback(
    (key: string, height: number) => {
      if (rowHeightsRef.current.get(key) === height) {
        return;
      }
      rowHeightsRef.current.set(key, height);
      recomputeBlank();
    },
    [recomputeBlank],
  );
  const onRowLayout = useCallback(
    (key: string, event: LayoutChangeEvent) => onRowHeight(key, event.nativeEvent.layout.height),
    [onRowHeight],
  );
  const onViewportLayout = useCallback(
    (event: LayoutChangeEvent) => {
      viewportHeightRef.current = event.nativeEvent.layout.height;
      pinToBottomUntilStable();
    },
    [pinToBottomUntilStable],
  );
  const onFooterLayout = useCallback(
    (event: LayoutChangeEvent) => {
      footerHeightRef.current = event.nativeEvent.layout.height;
      recomputeBlank();
    },
    [recomputeBlank],
  );
  const onScrollBeginDrag = useCallback(() => {
    anchorDetachedRef.current = true;
  }, []);

  const hasAnchor = anchorKey !== null;
  return {
    blank,
    hasAnchor,
    isVisible: settled || hasAnchor,
    jumpToLatest,
    listRef,
    onFooterLayout,
    onNewUserMessage,
    onRowHeight,
    onRowLayout,
    onScroll,
    onScrollBeginDrag,
    onViewportLayout,
    pinToBottomUntilStable,
    showJump,
  };
}
