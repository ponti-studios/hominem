import { LOCATION_TOOL_NAME } from '@hominem/chat';
import { deriveSessionSource } from '@hominem/chat/ui';
import { useApiClient } from '@hominem/rpc/react';
import { isObject } from '@hominem/utils';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { ChatGenerationFailedBar, getToolCallPhase, ToolApprovalContext } from '~/components/chat';
import { useChatActionsMenu } from '~/components/chat/chat-actions-menu';
import {
  ChatActionsSheet,
  type ChatActionsSection,
  type ChatActionsSheetHandle,
} from '~/components/chat/chat-actions-sheet';
import { useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { getDockKeyboardOffset } from '~/components/composer/composerDock.helpers';
import { ChatScreenDock } from '~/components/inbox/ChatScreenDock';
import { ChatScreenMessageList } from '~/components/inbox/ChatScreenMessageList';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { PerfProfiler } from '~/components/perf/perf-profiler';
import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import { useChatData } from '~/hooks/use-chat-data';
import { useChatSearch } from '~/hooks/use-chat-search';
import { useNetworkStatus } from '~/hooks/use-network-status';
import { exportChat, getChatTitle, useActiveChat, useEditChatMessage } from '~/services/chat';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { fetchAllChatMessages } from '~/services/chat/use-chat-messages';
import { useChatScreenGeneration } from '~/services/chat/use-chat-screen-generation';
import { useEarlierMessages } from '~/services/chat/use-earlier-messages';
import { useRenameChat } from '~/services/chat/use-rename-chat';
import { useIsPinned, usePin } from '~/services/inbox/use-sidebar';
import { getCurrentCity } from '~/services/location/current-city';
import { useAnswerLocationRequest } from '~/services/location/use-answer-location-request';
import {
  clearLastThread,
  clearResumeTarget,
  writeChatDraft,
  writeResumeTarget,
} from '~/services/navigation/launch-state';
import { NEW_CHAT_ROUTE } from '~/services/navigation/routes';
import { useStreamBenchTrigger } from '~/services/perf/use-stream-bench-trigger';
import t from '~/translations';

function isNotFoundError(error: unknown): boolean {
  return isObject(error) && 'status' in error && error.status === 404;
}

function findPendingToolCall(messages: ReturnType<typeof useChatData>['messages']) {
  return messages
    .flatMap((message) =>
      (message.toolCalls ?? []).map((toolCall) => ({ messageId: message.id, toolCall })),
    )
    .find(({ toolCall }) => getToolCallPhase(toolCall) === 'asking');
}

function getFailedMessageText(
  generation: ChatGenerationState | null,
  messages: ReturnType<typeof useChatData>['messages'],
) {
  if (generation?.stage !== 'failed' || !generation.userMessageId) {
    return undefined;
  }
  return messages.find((message) => message.id === generation.userMessageId)?.message;
}

function getListStatus({
  isConversationGone,
  isMessagesLoading,
  messagesError,
}: {
  isConversationGone: boolean;
  isMessagesLoading: boolean;
  messagesError: unknown;
}): { phase: 'loading' | 'ready'; error: 'missing' | 'load' | null } {
  const phase = isMessagesLoading ? 'loading' : 'ready';
  const error = isConversationGone ? 'missing' : messagesError ? 'load' : null;
  return { phase, error };
}

function useChatScreenStyles() {
  return useStyles((theme) => ({
    container: { flex: 1 },
    dockFloat: { bottom: 0, left: 0, position: 'absolute', right: 0 },
    offlineIndicator: {
      backgroundColor: theme.colors.muted,
      borderBottomWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
  }));
}

export function ChatScreen({ id }: { id: string }) {
  const router = useRouter();
  const { data: activeChat, error: activeChatError } = useActiveChat(id);
  const chatId = activeChat?.id ?? id;
  const { restingInset } = useComposerDockMetrics();
  const [dockHeight, setDockHeight] = useState(0);
  const [showDebug, setShowDebug] = useState(false);
  const { isOnline } = useNetworkStatus();
  const styles = useChatScreenStyles();

  const chatGeneration = useChatScreenGeneration(chatId);
  useStreamBenchTrigger(chatId);

  const leaveChat = useCallback(() => {
    clearLastThread(id);
    router.replace(NEW_CHAT_ROUTE);
  }, [id, router]);

  const { messages, messagesError, isMessagesLoading, refetchMessages } = useChatData({ chatId });
  const isConversationGone = isNotFoundError(activeChatError) || isNotFoundError(messagesError);
  const earlier = useEarlierMessages(chatId, messages);
  const { ids: earlierIds, isLoading: isLoadingEarlier, load: loadEarlier } = earlier;
  const earlierMessages = useMemo(
    () => ({
      hasMore: earlier.hasMore,
      ids: earlierIds,
      isLoading: isLoadingEarlier,
      onLoad: () => {
        void loadEarlier().catch(() => Alert.alert(t.chat.earlier.failed));
      },
    }),
    [earlier.hasMore, earlierIds, isLoadingEarlier, loadEarlier],
  );
  const search = useChatSearch(earlier.messages, chatId);
  const handleToggleDebug = useCallback(() => setShowDebug((value) => !value), []);

  const {
    cancelGeneration,
    dismissGeneration,
    generation,
    sendChatMessage,
    isChatSending,
    retryFailedMessage,
    retryActiveGeneration,
    regenerateMessage,
    respondToolCall,
    isRespondingToToolCall,
  } = chatGeneration;
  const chatSend = useMemo(
    () => ({ sendChatMessage, isChatSending }),
    [sendChatMessage, isChatSending],
  );
  const editMessage = useEditChatMessage(chatId);
  const handleEditMessage = useCallback(
    (messageId: string, content: string) => {
      void editMessage.mutateAsync({ messageId, content });
    },
    [editMessage],
  );

  const failedMessageText = getFailedMessageText(generation, messages);
  const [draftRevision, setDraftRevision] = useState(0);
  const editFailedMessage = useCallback(() => {
    if (failedMessageText) {
      writeChatDraft(chatId, failedMessageText);
      setDraftRevision((revision) => revision + 1);
    }
    dismissGeneration();
  }, [chatId, dismissGeneration, failedMessageText]);

  const pendingToolCall = findPendingToolCall(messages);
  const respondToToolCall = async (approved: boolean) => {
    if (!pendingToolCall) {
      return;
    }
    const asksLocation = pendingToolCall.toolCall.toolName === LOCATION_TOOL_NAME;
    const location = approved && asksLocation ? await getCurrentCity() : null;
    await respondToolCall({
      messageId: pendingToolCall.messageId,
      toolCallId: pendingToolCall.toolCall.toolCallId,
      // No city means the reply should ask for one instead.
      approved: asksLocation ? location !== null : approved,
      ...(location ? { location } : {}),
    });
  };
  // iOS asks the permission question itself, so a location request is answered without a tap.
  // The card stays as the way to try again if this fails.
  useAnswerLocationRequest(pendingToolCall?.toolCall, () => respondToToolCall(true));
  const toolApproval = {
    toolCallId: pendingToolCall?.toolCall.toolCallId,
    disabled: isRespondingToToolCall,
    respond: (approved: boolean) => {
      void respondToToolCall(approved).catch((error: unknown) =>
        Alert.alert(t.chat.answerFailed, error instanceof Error ? error.message : undefined),
      );
    },
  };
  const derivedSource = useMemo(
    () =>
      deriveSessionSource({
        messages: messages.map((message) => ({ role: message.role, content: message.message })),
      }),
    [messages],
  );
  const displayTitle = getChatTitle(activeChat?.title, derivedSource);

  const apiClient = useApiClient();
  const handleExportChat = useCallback(() => {
    const exportAll = async () => {
      const exportMessages = await fetchAllChatMessages(apiClient, chatId);
      const fallbackTime = new Date().toISOString();
      const createdAt = activeChat?.createdAt ?? exportMessages[0]?.createdAt ?? fallbackTime;
      await exportChat({
        title: displayTitle,
        createdAt,
        updatedAt: activeChat?.updatedAt ?? exportMessages.at(-1)?.createdAt ?? createdAt,
        messages: exportMessages,
      });
    };
    void exportAll().catch((error: unknown) => {
      Alert.alert(
        t.chat.actions.exportFailed,
        error instanceof Error ? error.message : String(error),
      );
    });
  }, [activeChat?.createdAt, activeChat?.updatedAt, apiClient, chatId, displayTitle]);

  useEffect(() => {
    writeResumeTarget({
      kind: 'chat',
      id: chatId,
      title: displayTitle,
      updatedAt: activeChat?.updatedAt ?? null,
    });
  }, [activeChat?.updatedAt, chatId, displayTitle]);

  useEffect(() => {
    return () => {
      clearResumeTarget();
    };
  }, []);

  const actionsSheetRef = useRef<ChatActionsSheetHandle>(null);
  const isPinned = useIsPinned('chat', chatId);
  const { mutate: pin } = usePin();
  const { mutate: rename } = useRenameChat(chatId);
  const askForTitle = () =>
    Alert.prompt(
      t.chat.rename.title,
      undefined,
      [
        { text: t.chat.rename.cancel, style: 'cancel' },
        {
          text: t.chat.rename.save,
          onPress: (title?: string) => {
            if (title?.trim()) {
              rename(title, {
                onError: (error) => Alert.alert(t.chat.rename.failed, error.message),
              });
            }
          },
        },
      ],
      'plain-text',
      displayTitle,
    );

  const chatMenuSections = useChatActionsMenu({
    chatId,
    canTransform: messages.length > 0,
    isConversationGone,
    messages,
    onChatArchive: leaveChat,
    onExportChat: handleExportChat,
    onOpenSearch: search.handleOpenSearch,
    onToggleDebug: handleToggleDebug,
    showDebug,
  });

  const pinSection: ChatActionsSection = {
    key: 'pin',
    items: [
      {
        key: 'pin',
        label: isPinned ? t.sidebar.unpin : t.sidebar.pin,
        icon: isPinned ? ('pin.slash' as const) : ('pin' as const),
        onPress: () => pin({ kind: 'chat', id: chatId, pinned: !isPinned }),
      },
      {
        key: 'rename',
        label: t.chat.rename.title,
        icon: 'pencil' as const,
        onPress: askForTitle,
      },
    ],
  };
  const menuSections = isConversationGone ? chatMenuSections : [pinSection, ...chatMenuSections];
  const listStatus = getListStatus({
    isConversationGone,
    isMessagesLoading,
    messagesError,
  });

  return (
    <>
      <Stack.Screen
        options={{
          headerLeft: () => <NativeMenuButton testID="chat-menu-button" />,
          title: displayTitle,
          headerRight: () => (
            <IconButton
              accessibilityLabel={t.chat.conversationActionsLabel}
              onPress={() => actionsSheetRef.current?.present()}
              testID="chat-more-button"
              variant="plain"
            >
              <AppIcon name="ellipsis" size={22} />
            </IconButton>
          ),
        }}
      />
      <ChatActionsSheet ref={actionsSheetRef} chatId={chatId} sections={menuSections} />

      <KeyboardAvoidingView
        automaticOffset
        behavior="padding"
        keyboardVerticalOffset={-getDockKeyboardOffset(restingInset)}
        style={styles.container}
      >
        {!isOnline ? (
          <View
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={styles.offlineIndicator}
            testID="chat-offline-indicator"
          >
            <AppText textAlign="center" variant="footnote" tone="mutedForeground">
              {t.chat.offlineIndicator}
            </AppText>
          </View>
        ) : null}
        <Column fill>
          <PerfProfiler id="chat-message-list">
            <ToolApprovalContext value={toolApproval}>
              <ChatScreenMessageList
                footer={
                  generation?.stage === 'failed' ? (
                    <ChatGenerationFailedBar
                      onEdit={failedMessageText ? editFailedMessage : undefined}
                      onRetry={retryActiveGeneration}
                    />
                  ) : null
                }
                earlier={earlierMessages}
                status={listStatus}
                refetchMessages={refetchMessages}
                onGoBack={leaveChat}
                search={search}
                showDebug={showDebug}
                onEdit={handleEditMessage}
                onRegenerate={regenerateMessage}
                onRetry={retryFailedMessage}
                generation={generation}
                bottomInset={dockHeight}
              />
            </ToolApprovalContext>
          </PerfProfiler>
          <View
            onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
            pointerEvents="box-none"
            style={styles.dockFloat}
          >
            <ChatScreenDock
              chatId={chatId}
              restingInset={restingInset}
              isConversationGone={isConversationGone}
              isAwaitingApproval={pendingToolCall !== undefined}
              draftRevision={draftRevision}
              generation={generation}
              onCancelGeneration={() => {
                void cancelGeneration();
              }}
              search={search}
              chatSend={chatSend}
            />
          </View>
        </Column>
      </KeyboardAvoidingView>
    </>
  );
}
