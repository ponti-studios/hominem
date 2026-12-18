import type { ChatMessageItem } from '@hominem/chat';
import { memo } from 'react';
import Animated from 'react-native-reanimated';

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

  const { role, isStreaming, failed } = message;
  const isUser = role.toLowerCase() === 'user';
  const reducedMotion = useReducedMotion();
  const rowEntering =
    isUser && entrance === 'new-message'
      ? reducedMotion
        ? nativeMotionAnimations.fadeInQuick
        : nativeMotionAnimations.fadeInDownQuick
      : undefined;
  const timestamp = message.createdAt ? formatTimestamp(message.createdAt) : '';
  const actions = {
    canRegenerate: !isUser && !isStreaming && !failed && onRegenerate !== undefined,
    canEdit: isUser && !isStreaming && onRequestEdit !== undefined,
    canDelete: !isStreaming && onDelete !== undefined,
  };
  const renderedToolCalls = message.toolCalls ?? [];
  const asking = renderedToolCalls.filter((call) => getToolCallPhase(call) === 'asking');
  const steps = renderedToolCalls.filter((call) => getToolCallPhase(call) !== 'asking');
  const hasBubble = isUser || isStreaming || failed || Boolean(message.message.trim());

  return (
    <Animated.View
      entering={rowEntering}
      style={[styles.message, isUser ? styles.messageUser : styles.messageAssistant]}
    >
      <MessageReasoning message={message} />
      <MessageToolCalls toolCalls={steps} />
      {hasBubble ? (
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
