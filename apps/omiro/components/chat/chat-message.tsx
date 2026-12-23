import type { ChatMessageItem } from '@hominem/chat';
import { memo } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { BlockView } from '~/components/blocks/BlockView';
import { useStyles } from '~/components/theme';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { nativeMotionAnimations } from '~/services/motion/native-motion';

import { ActiveMessageActions } from './chat-message-actions';
import { ChatMessageBubble } from './chat-message-bubble';
import { MessageReasoning } from './chat-message-reasoning';
import { MessageToolCalls } from './chat-message-tool-calls';
import { createChatMessageStyles } from './chat-message.styles';
import { getToolCallPhase } from './chat-tool-call.helpers';

type ChatMessageProps = {
  message: ChatMessageItem;
  showDebug?: boolean;
  onRequestEdit?: (messageId: string) => void;
  onRegenerate?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
  activity?: 'active' | 'idle';
  isLatestReply?: boolean;
  onActivate?: (messageId: string) => void;
  formatTimestamp: (value: string) => string;
  entrance?: 'new-message' | 'none';
  failure?: 'new' | 'none';
};

function getRowEntering(
  isUser: boolean,
  entrance: ChatMessageProps['entrance'],
  reducedMotion: boolean,
) {
  if (!isUser || entrance !== 'new-message') {
    return undefined;
  }
  return reducedMotion
    ? nativeMotionAnimations.fadeInQuick
    : nativeMotionAnimations.fadeInDownQuick;
}

function getActions({
  failed,
  isStreaming,
  isUser,
  onDelete,
  onRegenerate,
  onRequestEdit,
}: {
  failed: boolean;
  isStreaming: boolean;
  isUser: boolean;
  onDelete?: (messageId: string) => void;
  onRegenerate?: (messageId: string) => void;
  onRequestEdit?: (messageId: string) => void;
}) {
  return {
    canRegenerate: !isUser && !isStreaming && !failed && onRegenerate !== undefined,
    canEdit: isUser && !isStreaming && onRequestEdit !== undefined,
    canDelete: !isStreaming && onDelete !== undefined,
  };
}

function splitToolCalls(toolCalls: ChatMessageItem['toolCalls']) {
  const calls = toolCalls ?? [];
  return {
    asking: calls.filter((call) => getToolCallPhase(call) === 'asking'),
    steps: calls.filter((call) => getToolCallPhase(call) !== 'asking'),
  };
}

function hasBubble(isUser: boolean, isStreaming: boolean, failed: boolean, message: string) {
  return isUser || isStreaming || failed || Boolean(message.trim());
}

export const ChatMessage = memo(function ChatMessage({
  message,
  showDebug = false,
  onRequestEdit,
  onRegenerate,
  onDelete,
  onRetry,
  activity = 'idle',
  isLatestReply = false,
  onActivate,
  formatTimestamp,
  entrance = 'none',
  failure = 'none',
}: ChatMessageProps) {
  const styles = useStyles(createChatMessageStyles);

  const { role } = message;
  const isStreaming = Boolean(message.isStreaming);
  const failed = Boolean(message.failed);
  const isUser = role.toLowerCase() === 'user';
  const reducedMotion = useReducedMotion();
  const rowEntering = getRowEntering(isUser, entrance, reducedMotion);
  const timestamp = message.createdAt ? formatTimestamp(message.createdAt) : '';
  const actions = getActions({
    failed,
    isStreaming,
    isUser,
    onDelete,
    onRegenerate,
    onRequestEdit,
  });
  const { asking, steps } = splitToolCalls(message.toolCalls);
  const showBubble = hasBubble(isUser, isStreaming, failed, message.message);

  return (
    <Animated.View
      entering={rowEntering}
      style={[styles.message, isUser ? styles.messageUser : styles.messageAssistant]}
    >
      <MessageReasoning message={message} />
      <MessageToolCalls toolCalls={steps} />
      {showBubble ? (
        <ChatMessageBubble
          isNewlyFailed={failure === 'new'}
          isUser={isUser}
          message={message}
          styles={styles}
          onActivate={onActivate}
          onRetry={onRetry}
          reducedMotion={reducedMotion}
          showDebug={showDebug}
        />
      ) : null}
      {message.blocks?.map((block, index) => (
        <View key={index} style={styles.block}>
          <BlockView input={block} />
        </View>
      ))}
      <MessageToolCalls toolCalls={asking} />
      <ActiveMessageActions
        actions={actions}
        isActive={activity === 'active'}
        isPinned={isLatestReply && !isUser && !isStreaming && asking.length === 0}
        message={message}
        onDelete={onDelete}
        onEdit={() => onRequestEdit?.(message.id)}
        onRegenerate={onRegenerate}
        timestamp={timestamp}
      />
    </Animated.View>
  );
});
