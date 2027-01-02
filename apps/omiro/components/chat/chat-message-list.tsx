import type { ChatMessageItem } from '@hominem/chat';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type RefreshControlProps,
  Text,
  View,
} from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { countRender } from '~/services/perf/stream-perf';
import t from '~/translations';

import { MessageEditModal } from './chat-message-edit-modal';
import { ChatMessageListRow } from './chat-message-list-row';
import { ChatShimmerMessage } from './chat-shimmer-message';
import { useChatMessageListEditing } from './use-chat-message-list-editing';
import { useChatMessageListLifecycle } from './use-chat-message-list-lifecycle';
import { useChatMessageListScroll } from './use-chat-message-list-scroll';

const FOOTER_HEIGHT = 24;

function getLatestReplyId(
  generation: ChatGenerationState | null | undefined,
  hasSearchQuery: boolean,
  lastMessage: ChatMessageItem | undefined,
) {
  if (generation || hasSearchQuery) {
    return undefined;
  }
  return lastMessage?.role !== 'user' ? lastMessage?.id : undefined;
}

function isAnnouncementsInitialized(initialized: boolean, hasSearchQuery: boolean) {
  return initialized && !hasSearchQuery;
}

function isListLoading(
  isMessagesLoading: boolean,
  hasSearchQuery: boolean,
  searchIsLoading: boolean,
) {
  return isMessagesLoading || (hasSearchQuery && searchIsLoading);
}

function canScrollList(itemCount: number, refreshControl: unknown) {
  return itemCount > 0 || refreshControl !== undefined;
}

function getListEmptyComponent(
  hasSearchQuery: boolean,
  query: string,
  styles: ReturnType<typeof useChatMessageListStyles>['styles'],
  emptyState: React.ReactElement | null | undefined,
) {
  if (hasSearchQuery) {
    return <EmptySearch query={query} styles={styles} />;
  }
  return emptyState ?? null;
}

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
const itemSeparatorStyle = { height: ITEM_SEPARATOR_HEIGHT };
const ItemSeparator = () => <View style={itemSeparatorStyle} />;

interface EarlierMessages {
  hasMore: boolean;
  ids: ReadonlySet<string>;
  isLoading: boolean;
  onLoad: () => void;
}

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
  bottomInset?: number;
  generation?: ChatGenerationState | null;
  footer?: React.ReactNode;
  earlier?: EarlierMessages;
}

function useChatMessageListStyles() {
  const { foreground } = useAppTheme().colors;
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
    // No flexGrow: a short chat stretched to the list's height scrolls up by the composer's inset.
    content: { paddingHorizontal: 16 },
  }));
  return { foreground, styles };
}

function getEmptyListState({
  isLoading,
  hasSearchQuery,
  renderedMessages,
  emptyState,
  styles,
}: {
  isLoading: boolean;
  hasSearchQuery: boolean;
  renderedMessages: ChatMessageItem[];
  emptyState: React.ReactElement | null | undefined;
  styles: ReturnType<typeof useChatMessageListStyles>['styles'];
}): React.ReactElement | null {
  if (isLoading && renderedMessages.length === 0) {
    return (
      <View style={styles.loadingState}>
        <ChatShimmerMessage />
        <ChatShimmerMessage variant="user" />
        <ChatShimmerMessage />
      </View>
    );
  }

  if (!hasSearchQuery && renderedMessages.length === 0 && emptyState) {
    return <View style={styles.emptyState}>{emptyState}</View>;
  }

  return null;
}

function EmptySearch({
  query,
  styles,
}: {
  query: string;
  styles: ReturnType<typeof useChatMessageListStyles>['styles'];
}) {
  return (
    <View style={styles.emptySearch}>
      <Text style={styles.emptySearchText}>No messages matching &ldquo;{query}&rdquo;</Text>
    </View>
  );
}

function ChatMessageListFooter({
  children,
  onFooterLayout,
  onPressSentinel,
  onSentinelLayout,
  showFooter,
  spacerHeight,
  styles,
}: {
  children?: React.ReactNode;
  onFooterLayout: (event: LayoutChangeEvent) => void;
  onPressSentinel: () => void;
  onSentinelLayout: () => void;
  showFooter: boolean;
  spacerHeight: number;
  styles: ReturnType<typeof useChatMessageListStyles>['styles'];
}) {
  if (!showFooter) {
    return null;
  }
  return (
    <>
      <View onLayout={onFooterLayout}>{children}</View>
      <Pressable
        accessibilityLabel="Chat message list bottom"
        onLayout={onSentinelLayout}
        onPress={onPressSentinel}
        style={styles.bottomSentinel}
        testID="chat-message-list-bottom-sentinel"
      />
      <View style={{ height: spacerHeight }} />
    </>
  );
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
  bottomInset = 0,
  generation,
  footer,
  earlier,
}: ChatMessageListProps) {
  countRender('ChatMessageList');
  const { foreground, styles } = useChatMessageListStyles();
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
  const latestReplyId = getLatestReplyId(generation, hasSearchQuery, lastMessage);
  const [activeActionMessageId, setActiveActionMessageId] = useState<string | null>(null);
  const {
    isVisible,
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
  } = useChatMessageListScroll({
    bottomInset,
    isGenerating: Boolean(generation),
    renderedMessages,
  });
  const { announcedMessagesRef, didInitializeAnnouncementsRef } = useChatMessageListLifecycle({
    displayMessages,
    earlierIds: earlier?.ids,
    renderedMessages,
    isMessagesLoading,
    showSearch: search.isOpen,
    hasSearchQuery,
    onNewUserMessage,
  });
  const editing = useChatMessageListEditing({ messages: renderedMessages, onEdit });
  const hasList = renderedMessages.length > 0;

  const onActivate = useCallback(
    (messageId: string) =>
      setActiveActionMessageId((currentMessageId) =>
        currentMessageId === messageId ? null : messageId,
      ),
    [],
  );

  const earlierIds = earlier?.ids;
  const renderRow = useCallback(
    (item: ChatMessageItem) => {
      const previousMessage =
        announcedMessagesRef.current.get(item.renderKey ?? item.id) ??
        (earlierIds?.has(item.id) ? item : undefined);
      return (
        <ChatMessageListRow
          message={item}
          wasInitialized={isAnnouncementsInitialized(
            didInitializeAnnouncementsRef.current,
            hasSearchQuery,
          )}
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
      earlierIds,
      hasSearchQuery,
    ],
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

  const listEmptyComponent = getListEmptyComponent(
    hasSearchQuery,
    search.query,
    styles,
    emptyState,
  );
  const emptyListState = getEmptyListState({
    isLoading: isListLoading(isMessagesLoading, hasSearchQuery, search.isLoading),
    hasSearchQuery,
    renderedMessages,
    emptyState,
    styles,
  });
  if (emptyListState) {
    return emptyListState;
  }

  // Bottom only. React Native's scrollToEnd cannot reach the negative offset a top inset needs.
  const contentInset = { bottom: bottomInset };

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
      <View onLayout={onViewportLayout} style={styles.list}>
        <FlashList
          ref={listRef}
          keyboardShouldPersistTaps="handled"
          style={[styles.list, { opacity: isVisible ? 1 : 0 }]}
          onLoad={pinToBottomUntilStable}
          onContentSizeChange={onContentSizeChange}
          onScroll={onScroll}
          scrollEventThrottle={32}
          pointerEvents={generation ? 'box-none' : 'auto'}
          contentInset={contentInset}
          contentInsetAdjustmentBehavior="never"
          // iOS also scrolls to the top for a tap on the header, which lost the reader's place when
          // they opened the menu.
          scrollsToTop={false}
          ListEmptyComponent={listEmptyComponent}
          ListHeaderComponent={
            earlier?.hasMore && hasList && !hasSearchQuery ? (
              <Button
                label={t.chat.earlier.load}
                loading={earlier.isLoading}
                onPress={earlier.onLoad}
                size="sm"
                testID="chat-load-earlier"
                variant="ghost"
              />
            ) : null
          }
          ListFooterComponent={
            <ChatMessageListFooter
              onFooterLayout={onFooterLayout}
              onPressSentinel={() => setActiveActionMessageId(null)}
              onSentinelLayout={pinToBottomUntilStable}
              showFooter={hasList}
              spacerHeight={spacerHeight}
              styles={styles}
            >
              {footer}
            </ChatMessageListFooter>
          }
          contentContainerStyle={styles.content}
          ItemSeparatorComponent={ItemSeparator}
          data={renderedMessages}
          keyExtractor={keyExtractor}
          onScrollBeginDrag={() => {
            onScrollBeginDrag();
            setActiveActionMessageId(null);
          }}
          renderItem={renderItem}
          refreshControl={refreshControl}
          scrollEnabled={canScrollList(renderedMessages.length, refreshControl)}
          testID="chat-message-list"
        />
        {showJump ? (
          <PressableScale
            accessibilityLabel="Jump to latest message"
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
