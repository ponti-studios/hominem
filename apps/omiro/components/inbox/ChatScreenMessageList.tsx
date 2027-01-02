import { useState, type ComponentProps, type ReactNode } from 'react';
import { RefreshControl } from 'react-native';

import { ChatMessageList } from '~/components/chat';
import { EmptyState } from '~/components/ui/EmptyState';
import type { useChatSearch } from '~/hooks/use-chat-search';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import { formatRelativeAge } from '~/services/date/format-relative-age';
import t from '~/translations';

type ChatMessagesStatus = {
  phase: 'loading' | 'ready';
  error: 'missing' | 'load' | null;
};

type ChatScreenMessageListProps = {
  status: ChatMessagesStatus;
  refetchMessages: () => Promise<unknown>;
  onGoBack: () => void;
  search: ReturnType<typeof useChatSearch>;
  showDebug: boolean;
  onEdit: (messageId: string, content: string) => void;
  onRegenerate: (messageId: string) => void;
  onRetry: (messageId: string) => void;
  generation: ChatGenerationState | null;
  bottomInset: number;
  footer?: ReactNode;
  earlier?: ComponentProps<typeof ChatMessageList>['earlier'];
};

export function ChatScreenMessageList({
  status,
  refetchMessages,
  onGoBack,
  search,
  showDebug,
  onEdit,
  onRegenerate,
  onRetry,
  generation,
  bottomInset,
  footer,
  earlier,
}: ChatScreenMessageListProps) {
  // Only a pull shows the spinner. iOS moves the list down to make room for it, so showing it for
  // the refetch that follows every reply scrolls the chat by itself.
  const [isPulling, setIsPulling] = useState(false);
  const emptyState = (
    <EmptyState
      description={t.chat.emptyState.description}
      icon="bubble.left"
      title={t.chat.emptyState.title}
    />
  );
  const errorState =
    status.error === 'load' ? (
      <EmptyState
        action={{
          label: t.chat.loadErrorRetry,
          onPress: () => {
            void refetchMessages();
          },
        }}
        icon="arrow.clockwise.circle"
        title={t.chat.loadErrorTitle}
      />
    ) : null;
  const missingConversationState =
    status.error === 'missing' ? (
      <EmptyState
        action={{ label: t.chat.goBack, onPress: onGoBack }}
        description={t.chat.missingMessage}
        icon="bubble.left.and.exclamationmark.bubble.right"
        title={t.chat.missingTitle}
      />
    ) : null;

  return (
    <ChatMessageList
      bottomInset={bottomInset}
      isMessagesLoading={status.phase === 'loading'}
      displayMessages={search.displayMessages}
      search={{
        isOpen: search.showSearch,
        query: search.searchQuery,
        isLoading: search.isSearching,
      }}
      showDebug={showDebug}
      onEdit={onEdit}
      onRegenerate={onRegenerate}
      onRetry={onRetry}
      generation={generation}
      footer={footer}
      earlier={earlier}
      formatTimestamp={formatRelativeAge}
      emptyState={missingConversationState ?? errorState ?? emptyState}
      refreshControl=<RefreshControl
        refreshing={isPulling}
        onRefresh={() => {
          setIsPulling(true);
          void refetchMessages().finally(() => setIsPulling(false));
        }}
      />
    />
  );
}
