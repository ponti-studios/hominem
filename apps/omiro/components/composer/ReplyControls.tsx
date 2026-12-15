import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAppTheme } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { useLiveChat } from '~/services/chat/live-turn-store';
import { nativeMotionAnimations } from '~/services/motion/native-motion';
import t from '~/translations';

import { ComposerSendButton } from './ComposerSendButton';
import type { useReplySteering } from './useReplySteering';

type Steering = ReturnType<typeof useReplySteering>;
export function ReplyStatus({ state, chatId }: { state: Steering; chatId: string }) {
  const { turn } = useLiveChat(chatId);
  const { mutedForeground, primary } = useAppTheme().colors;
  return (
    <Animated.View
      entering={nativeMotionAnimations.fadeInQuick}
      exiting={nativeMotionAnimations.fadeOutQuick}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingLeft: 14,
        paddingRight: 4,
        paddingBottom: 6,
      }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: primary }} />
      <Text style={{ flex: 1, fontSize: 15, color: mutedForeground }}>
        {state.stopping
          ? t.chat.generation.stoppingShort
          : state.queued
            ? t.chat.generation.queued
            : turn?.reply === 'pending'
              ? t.chat.thinkingIndicator
              : t.chat.generation.writing}
      </Text>
      <ComposerSendButton
        icon="stop.fill"
        size={40}
        accessibilityLabel={t.chat.generation.stopA11y}
        testID="chat-generation-stop"
        disabled={state.stopping}
        onPress={state.stop}
      />
    </Animated.View>
  );
}
export function ReplyActions({ state }: { state: Steering }) {
  return (
    <Animated.View
      entering={nativeMotionAnimations.fadeInQuick}
      style={{ flex: 1, flexDirection: 'row', gap: 8, padding: 6 }}
    >
      <Button
        style={{ flex: 1, borderRadius: 24, paddingHorizontal: 8 }}
        label={state.queued ? t.chat.generation.undoQueue : t.chat.generation.queueNext}
        variant="outline"
        testID="chat-queue"
        onPress={state.queued ? state.undo : state.queue}
        disabled={state.stopping}
      />
      <Button
        style={{ flex: 1, borderRadius: 24, paddingHorizontal: 8 }}
        label={t.chat.generation.steerNow}
        testID="chat-steer"
        onPress={state.steer}
        disabled={state.stopping}
      />
    </Animated.View>
  );
}
