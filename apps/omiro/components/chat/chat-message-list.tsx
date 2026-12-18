import type { ChatMessageItem } from '@hominem/chat';
import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type RefreshControlProps,
  Text,
  View,
} from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { countRender } from '~/services/perf/stream-perf';

import { MessageEditModal } from './chat-message-edit-modal';
import { ChatMessageListRow } from './chat-message-list-row';
import { ChatShimmerMessage } from './chat-shimmer-message';
import { useChatMessageListEditing } from './use-chat-message-list-editing';
import { useChatMessageListLifecycle } from './use-chat-message-list-lifecycle';

const AUTO_SCROLL_TO_BOTTOM_THRESHOLD = 0.25;
const FOLLOW_BOTTOM_DISTANCE = 120;
const JUMP_PILL_DISTANCE = 600;

function MeasuredRow({
  rowKey,
  onMeasure,
  onLayout,
  children,
}: {
  rowKey: string;
  onMeasure: (key: string, height: number) => void;
  onLayout: (key: string, event: LayoutChangeEvent) => void;
  children: React.ReactNode;
}) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    ref.current?.measure((_x, _y, _width, height) => {
      if (height > 0) {
        onMeasure(rowKey, height);
      }
    });
  }, [rowKey, onMeasure]);
  return (
    <View ref={ref} collapsable={false} onLayout={(event) => onLayout(rowKey, event)}>
      {children}
    </View>
  );
}

const keyExtractor = (item: ChatMessageItem) => item.renderKey ?? item.id;
const ITEM_SEPARATOR_HEIGHT = 20;
const FOOTER_HEIGHT = 24;
const itemSeparatorStyle = { height: ITEM_SEPARATOR_HEIGHT };
const ItemSeparator = () => <View style={itemSeparatorStyle} />;

interface ChatMessageListProps {
  isMessagesLoading: boolean;
  displayMessages: ChatMessageItem[];
  search: { isOpen: boolean; query: string; isLoading: boolean };
  showDebug: boolean;
  onEdit?: (messageId: string, content: string) => void;
  onRegenerate?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
  formatTimestamp: (value: string) => string;
  emptyState?: React.ReactElement | null;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  topInset?: number;
  bottomInset?: number;
  generation?: ChatGenerationState | null;
  footer?: React.ReactNode;
}

function getEmptyListState({
  isLoading,
  hasSearchQuery,
  renderedMessages,
  emptyState,
  topInset,
  styles,
}: {
  isLoading: boolean;
  hasSearchQuery: boolean;
  renderedMessages: ChatMessageItem[];
  emptyState: React.ReactElement | null | undefined;
  topInset: number;
  styles: ReturnType<typeof useStyles>;
}): React.ReactElement | null {
  if (isLoading && renderedMessages.length === 0) {
    return (
      <View style={[styles.loadingState, { marginTop: topInset }]}>
        <ChatShimmerMessage />
        <ChatShimmerMessage variant="user" />
        <ChatShimmerMessage />
      </View>
    );
  }

  if (!hasSearchQuery && renderedMessages.length === 0 && emptyState) {
    return <View style={[styles.emptyState, { paddingTop: topInset }]}>{emptyState}</View>;
  }

  return null;
}

export function ChatMessageList({
  isMessagesLoading,
  displayMessages,
  search,
  showDebug,
  onEdit,
  onRegenerate,
  onDelete,
  onRetry,
  formatTimestamp,
  emptyState,
  refreshControl,
  topInset = 0,
  bottomInset = 0,
  generation,
  footer,
}: ChatMessageListProps) {
  countRender('ChatMessageList');
  const styles = useStyles((theme) => ({
    emptySearch: { alignItems: 'center', paddingTop: 28 },
    emptySearchText: { fontFamily: fontFamilies.mono, color: theme.colors.tertiary },
    loadingState: { flex: 1, paddingTop: 12 },
    emptyState: { flex: 1 },
    list: { flex: 1 },
    bottomSentinel: { height: FOOTER_HEIGHT },
    jumpPill: {
      position: 'absolute',
      alignSelf: 'center',
      bottom: 12,
      height: 36,
      width: 36,
      borderRadius: borderRadii.md,
    },
    jumpGlass: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  }));
  const { foreground } = useAppTheme().colors;
  const targetMessageId = generation?.targetMessageId;
  const renderedMessages = useMemo(
    () =>
      targetMessageId
        ? displayMessages.filter((message) => message.id !== targetMessageId)
        : displayMessages,
    [displayMessages, targetMessageId],
  );
  const hasSearchQuery = search.isOpen && search.query.length > 0;
  const lastMessage = renderedMessages.at(-1);
  const latestReplyId =
    !generation && !hasSearchQuery && lastMessage?.role !== 'user' ? lastMessage?.id : undefined;
  const footerHeightRef = useRef(0);
  const [settled, setSettled] = useState(false);
  const [activeActionMessageId, setActiveActionMessageId] = useState<string | null>(null);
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

  useEffect(() => {
    recomputeBlank();
  }, [recomputeBlank]);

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
    setSettled(true);
  }, []);

  const { announcedMessagesRef, didInitializeAnnouncementsRef } = useChatMessageListLifecycle({
    displayMessages,
    renderedMessages,
    isMessagesLoading,
    showSearch: search.isOpen,
    hasSearchQuery,
    onNewUserMessage,
  });
  const editing = useChatMessageListEditing({ messages: renderedMessages, onEdit });
  const hasList = renderedMessages.length > 0;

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

  const isGenerating = Boolean(generation);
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
    if (!hasList || settled) {
      return;
    }
    const timeout = setTimeout(() => setSettled(true), 800);
    return () => clearTimeout(timeout);
  }, [hasList, settled]);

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

  const onActivate = useCallback(
    (messageId: string) =>
      setActiveActionMessageId((currentMessageId) =>
        currentMessageId === messageId ? null : messageId,
      ),
    [],
  );

  const renderRow = useCallback(
    (item: ChatMessageItem) => {
      const previousMessage = announcedMessagesRef.current.get(item.renderKey ?? item.id);
      return (
        <ChatMessageListRow
          message={item}
          wasInitialized={didInitializeAnnouncementsRef.current && !hasSearchQuery}
          previousMessage={previousMessage}
          isActive={activeActionMessageId === item.id}
          isLatestReply={item.id === latestReplyId}
          onActivate={onActivate}
          onRequestEdit={onEdit ? editing.requestEdit : undefined}
          onRegenerate={onRegenerate}
          onDelete={onDelete}
          onRetry={onRetry}
          formatTimestamp={formatTimestamp}
          showDebug={showDebug}
        />
      );
    },
    [
      activeActionMessageId,
      latestReplyId,
      onActivate,
      formatTimestamp,
      onDelete,
      onEdit,
      onRegenerate,
      onRetry,
      showDebug,
      editing.requestEdit,
      didInitializeAnnouncementsRef,
      announcedMessagesRef,
      hasSearchQuery,
    ],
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
  const renderItem = useCallback<ListRenderItem<ChatMessageItem>>(
    ({ item }) => {
      const key = item.renderKey ?? item.id;
      return (
        <MeasuredRow rowKey={key} onMeasure={onRowHeight} onLayout={onRowLayout}>
          {renderRow(item)}
        </MeasuredRow>
      );
    },
    [renderRow, onRowHeight, onRowLayout],
  );

  const emptySearch = hasSearchQuery ? (
    <View style={styles.emptySearch}>
      <Text style={styles.emptySearchText}>No messages matching &ldquo;{search.query}&rdquo;</Text>
    </View>
  ) : null;

  const listEmptyComponent = hasSearchQuery ? emptySearch : (emptyState ?? null);
  const emptyListState = getEmptyListState({
    isLoading: isMessagesLoading || (hasSearchQuery && search.isLoading),
    hasSearchQuery,
    renderedMessages,
    emptyState,
    topInset,
    styles,
  });
  if (emptyListState) {
    return emptyListState;
  }

  return (
    <>
      <MessageEditModal
        content={editing.message?.message ?? ''}
        draftMessage={editing.draft}
        onCancel={editing.close}
        onChangeDraft={editing.setDraft}
        onSave={editing.save}
        visible={editing.messageId !== null}
      />
      <View
        onLayout={(event) => {
          viewportHeightRef.current = event.nativeEvent.layout.height;
          pinToBottomUntilStable();
        }}
        style={styles.list}
      >
        <FlashList
          ref={listRef}
          keyboardShouldPersistTaps="handled"
          style={[styles.list, { opacity: settled ? 1 : 0 }]}
          onLoad={pinToBottomUntilStable}
          onContentSizeChange={pinToBottomUntilStable}
          onScroll={onScroll}
          scrollEventThrottle={32}
          pointerEvents={generation ? 'box-none' : 'auto'}
          contentInset={blank > 0 ? { bottom: blank } : undefined}
          contentInsetAdjustmentBehavior="never"
          ListEmptyComponent={listEmptyComponent}
          ListFooterComponent={
            renderedMessages.length > 0 ? (
              <>
                <View
                  onLayout={(event) => {
                    footerHeightRef.current = event.nativeEvent.layout.height;
                    recomputeBlank();
                  }}
                >
                  {footer}
                </View>
                <Pressable
                  accessibilityLabel="Chat message list bottom"
                  onLayout={pinToBottomUntilStable}
                  onPress={() => setActiveActionMessageId(null)}
                  style={styles.bottomSentinel}
                  testID="chat-message-list-bottom-sentinel"
                />
              </>
            ) : null
          }
          contentContainerStyle={{
            flexGrow: anchorKey ? 0 : 1,
            paddingHorizontal: 16,
            paddingTop: topInset,
            paddingBottom: bottomInset,
          }}
          ItemSeparatorComponent={ItemSeparator}
          data={renderedMessages}
          keyExtractor={keyExtractor}
          maintainVisibleContentPosition={{
            startRenderingFromBottom: !anchorKey,
            autoscrollToBottomThreshold: anchorKey ? undefined : AUTO_SCROLL_TO_BOTTOM_THRESHOLD,
          }}
          onScrollBeginDrag={() => {
            anchorDetachedRef.current = true;
            setActiveActionMessageId(null);
          }}
          renderItem={renderItem}
          refreshControl={refreshControl}
          scrollEnabled={renderedMessages.length > 0 || refreshControl !== undefined}
          testID="chat-message-list"
        />
        {showJump ? (
          <PressableScale
            accessibilityLabel="Jump to latest message"
            accessibilityRole="button"
            onPress={jumpToLatest}
            style={styles.jumpPill}
            testID="chat-jump-to-latest"
          >
            <Surface style={styles.jumpGlass}>
              <AppIcon name="arrow.down" size={16} tintColor={foreground} />
            </Surface>
          </PressableScale>
        ) : null}
      </View>
    </>
  );
}
