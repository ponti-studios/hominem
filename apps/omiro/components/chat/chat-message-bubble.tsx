import type { ChatMessageItem } from '@hominem/chat';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import AppIcon from '~/components/ui/icon';
import { useStreamingMessageText } from '~/services/chat/streaming-text-store';
import { nativeMotionAnimations } from '~/services/motion/native-motion';
import t from '~/translations';

import { MessageContent } from './chat-message-content';
import { MessageDebug } from './chat-message-debug';
import type { ChatMessageStyles } from './chat-message.styles';
import { ChatThinkingIndicator } from './chat-thinking-indicator';
import { parseReplySchedule } from './reply-schedule';

type ChatMessageBubbleProps = {
  message: ChatMessageItem;
  styles: ChatMessageStyles;
  isUser: boolean;
  showDebug: boolean;
  isNewlyFailed: boolean;
  reducedMotion: boolean;
  onActivate?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
};

function getBannerAnimations(reducedMotion: boolean, isNewlyFailed: boolean) {
  if (!isNewlyFailed) {
    return {
      bannerEntering: undefined,
      bannerExiting: reducedMotion
        ? nativeMotionAnimations.fadeOutQuick
        : nativeMotionAnimations.fadeOutUpQuick,
    };
  }
  return {
    bannerEntering: reducedMotion
      ? nativeMotionAnimations.fadeInQuick
      : nativeMotionAnimations.fadeInDownQuick,
    bannerExiting: reducedMotion
      ? nativeMotionAnimations.fadeOutQuick
      : nativeMotionAnimations.fadeOutUpQuick,
  };
}

function MessageImages({
  images,
  styles,
}: {
  images: ChatMessageItem['images'];
  styles: ChatMessageStyles;
}) {
  if (!images?.length) {
    return null;
  }
  return (
    <View style={styles.imageRow}>
      {images.map((image) => (
        <Image
          accessibilityLabel={t.chat.attachedPhotoA11y}
          contentFit="cover"
          key={image.id}
          source={{ uri: image.url }}
          style={styles.image}
          testID={`chat-message-image-${image.id}`}
        />
      ))}
    </View>
  );
}

export function ChatMessageBubble({
  message,
  styles,
  isUser,
  showDebug,
  isNewlyFailed,
  reducedMotion,
  onActivate,
  onRetry,
}: ChatMessageBubbleProps) {
  const isStreaming = Boolean(message.isStreaming);
  const enableMarkdown = !isUser && !isStreaming;
  const schedule = useMemo(
    () => (enableMarkdown ? parseReplySchedule(message.message) : null),
    [enableMarkdown, message.message],
  );
  const { bannerEntering, bannerExiting } = getBannerAnimations(reducedMotion, isNewlyFailed);
  const textStyle = isUser ? styles.userText : styles.assistantText;
  const hideUserText = isUser && !message.message.trim();

  return (
    <Pressable
      accessible={!schedule?.reason}
      accessibilityHint={isUser ? t.chat.youLabel : t.chat.assistantLabel}
      onPress={isStreaming ? undefined : () => onActivate?.(message.id)}
      style={[isUser ? styles.userBubble : styles.assistantBubble, isUser && styles.continuous]}
      testID={`chat-message-${message.id}`}
    >
      <View style={styles.content}>
        <MessageImages images={message.images} styles={styles} />
        {hideUserText ? null : (
          <MessageContent
            content={message.message}
            enableMarkdown={enableMarkdown}
            schedule={schedule}
            streamingId={!isUser && isStreaming ? message.id : undefined}
            textStyle={textStyle}
          >
            <AssistantThinkingIndicator
              hasCommittedText={Boolean(message.message.trim())}
              id={message.id}
              isStreaming={isStreaming}
              isUser={isUser}
            />
          </MessageContent>
        )}

        <MessageFailureNotice
          message={message}
          isUser={isUser}
          onRetry={onRetry}
          bannerEntering={bannerEntering}
          bannerExiting={bannerExiting}
          styles={styles}
        />
        <MessageDebugPanel message={message} showDebug={showDebug} isStreaming={isStreaming} />
      </View>
    </Pressable>
  );
}

function AssistantThinkingIndicator({
  hasCommittedText,
  id,
  isStreaming,
  isUser,
}: {
  hasCommittedText: boolean;
  id: string;
  isStreaming: boolean;
  isUser: boolean;
}) {
  const streamedText = useStreamingMessageText(id);
  const hidden = isUser || !isStreaming || hasCommittedText || Boolean(streamedText.trim());
  if (hidden) {
    return null;
  }
  return <ChatThinkingIndicator />;
}

function UserRetryNotice({
  bannerEntering,
  bannerExiting,
  message,
  onRetry,
  styles,
}: {
  bannerEntering: ReturnType<typeof getBannerAnimations>['bannerEntering'];
  bannerExiting: ReturnType<typeof getBannerAnimations>['bannerExiting'];
  message: ChatMessageItem;
  onRetry?: (messageId: string) => void;
  styles: ChatMessageStyles;
}) {
  return (
    <Animated.View entering={bannerEntering} exiting={bannerExiting}>
      <Pressable
        accessibilityLabel={t.chat.retryMessageA11y}
        accessibilityRole="button"
        style={styles.retryRow}
        onPress={() => onRetry?.(message.id)}
      >
        <AppIcon name="exclamationmark.circle.fill" size={13} tintColor={styles.retryText.color} />
        <Text style={styles.retryText}>
          {message.error || t.chat.failedToSend} · {t.chat.tapToRetry}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function AssistantInterruptedNotice({
  bannerEntering,
  bannerExiting,
  styles,
}: {
  bannerEntering: ReturnType<typeof getBannerAnimations>['bannerEntering'];
  bannerExiting: ReturnType<typeof getBannerAnimations>['bannerExiting'];
  styles: ChatMessageStyles;
}) {
  return (
    <Animated.View entering={bannerEntering} exiting={bannerExiting}>
      <View style={styles.interruptedRow}>
        <AppIcon name="exclamationmark.circle" size={13} tintColor={styles.interruptedText.color} />
        <Text style={styles.interruptedText}>{t.chat.responseInterrupted}</Text>
      </View>
    </Animated.View>
  );
}

function MessageFailureNotice({
  message,
  isUser,
  onRetry,
  bannerEntering,
  bannerExiting,
  styles,
}: {
  message: ChatMessageItem;
  isUser: boolean;
  onRetry?: (messageId: string) => void;
  bannerEntering: ReturnType<typeof getBannerAnimations>['bannerEntering'];
  bannerExiting: ReturnType<typeof getBannerAnimations>['bannerExiting'];
  styles: ChatMessageStyles;
}) {
  if (!message.failed) {
    return null;
  }
  if (isUser) {
    return (
      <UserRetryNotice
        bannerEntering={bannerEntering}
        bannerExiting={bannerExiting}
        message={message}
        onRetry={onRetry}
        styles={styles}
      />
    );
  }
  return (
    <AssistantInterruptedNotice
      bannerEntering={bannerEntering}
      bannerExiting={bannerExiting}
      styles={styles}
    />
  );
}

function MessageDebugPanel({
  message,
  showDebug,
  isStreaming,
}: {
  message: ChatMessageItem;
  showDebug: boolean;
  isStreaming: boolean;
}) {
  if (!showDebug || isStreaming) {
    return null;
  }
  return (
    <MessageDebug
      hasReasoning={Boolean(message.reasoning && message.reasoning.trim().length > 0)}
      message={message}
    />
  );
}
