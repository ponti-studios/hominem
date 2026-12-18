import { deriveSessionSource } from '@hominem/chat/ui';
import { isObject } from '@hominem/utils';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { ChatGenerationFailedBar, getToolCallPhase, ToolApprovalContext } from '~/components/chat';
import { useChatActionsMenu } from '~/components/chat/chat-actions-menu';
import {
  ChatActionsSheet,
  type ChatActionsSheetHandle,
} from '~/components/chat/chat-actions-sheet';
import { useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { getDockKeyboardOffset } from '~/components/composer/composerDock.helpers';
import { ChatScreenDock } from '~/components/inbox/ChatScreenDock';
import { ChatScreenMessageList } from '~/components/inbox/ChatScreenMessageList';
import { useFloatingHeaderHeight } from '~/components/navigation/floating-header';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { PerfProfiler } from '~/components/perf/perf-profiler';
import { useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { useChatData } from '~/hooks/use-chat-data';
import { useChatSearch } from '~/hooks/use-chat-search';
import { useNetworkStatus } from '~/hooks/use-network-status';
import {
  exportChat,
  getChatTitle,
  useActiveChat,
  useAutoUpdateChatTitle,
  useEditChatMessage,
} from '~/services/chat';
import { useChatScreenGeneration } from '~/services/chat/use-chat-screen-generation';
import { useIsPinned, usePin } from '~/services/inbox/use-sidebar';
import {
  clearLastThread,
  clearResumeTarget,
  writeChatDraft,
  writeResumeTarget,
} from '~/services/navigation/launch-state';
import { NEW_CHAT_ROUTE } from '~/services/navigation/routes';
import { useStreamBenchTrigger } from '~/services/perf/use-stream-bench-trigger';
import { useWatchTranscriptSender } from '~/services/watch/use-watch-transcript-sender';
import { watchTurnGenerationId } from '~/services/watch/watch-activity';
import type { PendingWatchTranscript } from '~/services/watch/watch-transcript-store';
import t from '~/translations';

function isNotFoundError(error: unknown): boolean {
  return isObject(error) && 'status' in error && error.status === 404;
}

export function ChatScreen({ id }: { id: string }) {
  const router = useRouter();
  const { data: activeChat, error: activeChatError } = useActiveChat(id);
  const chatId = activeChat?.id ?? id;
  const { restingInset } = useComposerDockMetrics();
  const [dockHeight, setDockHeight] = useState(0);
  const headerHeight = useFloatingHeaderHeight();
  const [showDebug, setShowDebug] = useState(false);
  const { isOnline } = useNetworkStatus();
  const styles = useStyles((theme) => ({
    container: { flex: 1 },
    body: { flex: 1 },
    // The composer floats over the message list rather than sitting below it.
    dockFloat: { bottom: 0, left: 0, position: 'absolute', right: 0 },
    offlineIndicator: {
      marginTop: headerHeight,
      backgroundColor: theme.colors.muted,
      borderBottomWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    offlineText: {
      ...theme.textVariants.footnote,
      textAlign: 'center',
      color: theme.colors.mutedForeground,
    },
  }));

  const chatGeneration = useChatScreenGeneration(chatId);
  useStreamBenchTrigger(chatId);

  // An archived or missing chat can't be the main screen: forget it and start a new chat.
  const leaveChat = useCallback(() => {
    clearLastThread(id);
    router.replace(NEW_CHAT_ROUTE);
  }, [id, router]);
  const handleChatArchive = leaveChat;

  const { messages, messagesError, isMessagesLoading, isMessagesRefreshing, refetchMessages } =
    useChatData({ chatId });
  const isConversationGone = isNotFoundError(activeChatError) || isNotFoundError(messagesError);
  const search = useChatSearch(messages, chatId);
  const handleToggleDebug = useCallback(() => setShowDebug((value) => !value), []);

  // Owned here rather than inside Composer, so the composer's send and the
  // message list's retry action share one mutation instead of racing two
  // separate streams.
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

  const failedMessageText =
    generation?.stage === 'failed' && generation.userMessageId
      ? messages.find((message) => message.id === generation.userMessageId)?.message
      : undefined;
  // Hands the failed message back to the composer: it remounts with the text
  // restored, ready to edit and send again.
  const [draftRevision, setDraftRevision] = useState(0);
  const editFailedMessage = useCallback(() => {
    if (failedMessageText) {
      writeChatDraft(chatId, failedMessageText);
      setDraftRevision((revision) => revision + 1);
    }
    dismissGeneration();
  }, [chatId, dismissGeneration, failedMessageText]);

  // The assistant is waiting on a yes/no for a tool call: the card in the
  // conversation asks, and sending waits until it is answered.
  const pendingToolCall = messages
    .flatMap((message) =>
      (message.toolCalls ?? []).map((toolCall) => ({ messageId: message.id, toolCall })),
    )
    .find(({ toolCall }) => getToolCallPhase(toolCall) === 'asking');
  const respondToToolCall = async (approved: boolean) => {
    if (!pendingToolCall) {
      return;
    }
    await respondToolCall({
      messageId: pendingToolCall.messageId,
      toolCallId: pendingToolCall.toolCall.toolCallId,
      approved,
    });
  };
  const toolApproval = {
    toolCallId: pendingToolCall?.toolCall.toolCallId,
    disabled: isRespondingToToolCall,
    respond: (approved: boolean) => {
      void respondToToolCall(approved);
    },
  };
  // A chat still on the default title is named from its first user message.
  const derivedSource = useMemo(
    () =>
      deriveSessionSource({
        messages: messages.map((message) => ({ role: message.role, content: message.message })),
      }),
    [messages],
  );
  const displayTitle = getChatTitle(activeChat?.title, derivedSource);

  const autoUpdateChatTitle = useAutoUpdateChatTitle(chatId);
  const sendWatchTranscript = useCallback(
    async (entry: PendingWatchTranscript) => {
      const generationId = watchTurnGenerationId(entry.turnId);
      await sendChatMessage({
        message: entry.transcript,
        responseModality: 'audio',
        ...(generationId ? { generationId } : {}),
      });
      void autoUpdateChatTitle(entry.transcript);
    },
    [autoUpdateChatTitle, sendChatMessage],
  );
  useWatchTranscriptSender(chatId, sendWatchTranscript);

  const handleExportChat = useCallback(() => {
    const fallbackTime = new Date().toISOString();
    const createdAt = activeChat?.createdAt ?? messages[0]?.createdAt ?? fallbackTime;
    exportChat({
      title: displayTitle,
      createdAt,
      updatedAt: activeChat?.updatedAt ?? messages.at(-1)?.createdAt ?? createdAt,
      messages,
    }).catch((error) => {
      Alert.alert(
        t.chat.actions.exportFailed,
        error instanceof Error ? error.message : String(error),
      );
    });
  }, [activeChat?.createdAt, activeChat?.updatedAt, displayTitle, messages]);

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

  const chatMenuSections = useChatActionsMenu({
    chatId,
    canTransform: messages.length > 0,
    isConversationGone,
    messages,
    onChatArchive: handleChatArchive,
    onExportChat: handleExportChat,
    onOpenSearch: search.handleOpenSearch,
    onToggleDebug: handleToggleDebug,
    showDebug,
  });

  const menuSections = isConversationGone
    ? chatMenuSections
    : [
        {
          key: 'pin',
          items: [
            {
              key: 'pin',
              label: isPinned ? t.sidebar.unpin : t.sidebar.pin,
              icon: isPinned ? ('pin.slash' as const) : ('pin' as const),
              onPress: () => pin({ kind: 'chat', id: chatId, pinned: !isPinned }),
            },
          ],
        },
        ...chatMenuSections,
      ];

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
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

      {/* The column shrinks with the keyboard, so the list always ends where the composer begins.
          KeyboardAvoidingView pads by keyboard height + offset, and the dock already carries
          restingInset of its own bottom padding, so the offset is negative to cancel it. */}
      <KeyboardAvoidingView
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
            <Text style={styles.offlineText}>{t.chat.offlineIndicator}</Text>
          </View>
        ) : null}
        {/* An absolute child ignores its parent's padding, so the floating composer needs this
            box: it ends where the keyboard padding begins. */}
        <View style={styles.body}>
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
                status={{
                  phase: isMessagesLoading
                    ? 'loading'
                    : isMessagesRefreshing
                      ? 'refreshing'
                      : 'ready',
                  error: isConversationGone ? 'missing' : messagesError ? 'load' : null,
                }}
                refetchMessages={refetchMessages}
                onGoBack={leaveChat}
                search={search}
                showDebug={showDebug}
                onEdit={handleEditMessage}
                onRegenerate={regenerateMessage}
                onRetry={retryFailedMessage}
                generation={generation}
                topInset={headerHeight}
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
        </View>
      </KeyboardAvoidingView>
    </>
  );
}
