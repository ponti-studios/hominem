import type { ReactNode } from 'react';
import Animated from 'react-native-reanimated';

import { ChatSearchBar } from '~/components/chat';
import { Composer } from '~/components/composer/Composer';
import { ComposerDock } from '~/components/composer/ComposerDock';
import { PendingOutboxTurns } from '~/components/outbox/PendingOutboxTurns';
import type { useChatSearch } from '~/hooks/use-chat-search';
import type { ChatGenerationState } from '~/services/chat/chat-generation';
import type { useSendMessage } from '~/services/chat/use-send-message';
import { nativeMotionAnimations } from '~/services/motion/native-motion';

function DockSlot({ children, slot }: { children: ReactNode; slot: string }) {
  return (
    <Animated.View
      entering={nativeMotionAnimations.fadeInQuick}
      exiting={nativeMotionAnimations.fadeOutQuick}
      key={slot}
    >
      {children}
    </Animated.View>
  );
}

type ChatScreenDockProps = {
  chatId: string;
  restingInset: number;
  isConversationGone: boolean;
  isAwaitingApproval: boolean;
  draftRevision: number;
  generation: ChatGenerationState | null;
  onCancelGeneration: () => void;
  search: ReturnType<typeof useChatSearch>;
  chatSend: Pick<ReturnType<typeof useSendMessage>, 'sendChatMessage' | 'isChatSending'>;
};

export function ChatScreenDock({
  chatId,
  restingInset,
  isConversationGone,
  isAwaitingApproval,
  draftRevision,
  generation,
  onCancelGeneration,
  search,
  chatSend,
}: ChatScreenDockProps) {
  if (isConversationGone) {
    return null;
  }

  const isReplying = generation !== null && generation.stage !== 'failed' && !isAwaitingApproval;

  return (
    <ComposerDock inFlow restingInset={restingInset} testID="chat-composer-dock">
      <PendingOutboxTurns orderingKey={`chat:${chatId}`} />
      {search.showSearch ? (
        <DockSlot slot="search">
          <ChatSearchBar
            inputRef={search.searchInputRef}
            onChangeQuery={search.handleSearchQueryChange}
            onClose={search.handleCloseSearch}
            query={search.searchQuery}
            resultCount={search.displayMessages.length}
            isSearching={search.isSearching}
          />
        </DockSlot>
      ) : (
        <DockSlot slot="composer">
          <Composer
            key={draftRevision}
            mode="chat"
            chatId={chatId}
            chatSend={chatSend}
            isAwaitingApproval={isAwaitingApproval}
            generationFailed={generation?.stage === 'failed'}
            generation={
              isReplying
                ? {
                    id: generation.id,
                    error: generation.error,
                    isStopping: generation.stage === 'stopping' || generation.stage === 'cancelled',
                    onCancel: onCancelGeneration,
                  }
                : undefined
            }
          />
        </DockSlot>
      )}
    </ComposerDock>
  );
}
