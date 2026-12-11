import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { nativeMotionAnimations } from '~/services/motion/native-motion';
import t from '~/translations';

import { useToolCardStyles } from './chat-card.styles';

interface ChatGenerationFailedBarProps {
  onRetry?: () => void;
  // Puts the failed message back in the composer. Hidden when there is no
  // message to restore.
  onEdit?: () => void;
}

// Sits under the message that got no answer. Working and stopping have nothing
// like it -- the thinking indicator is the only "working" signal, and the
// composer swaps its send button for stop.
export function ChatGenerationFailedBar({ onEdit, onRetry }: ChatGenerationFailedBarProps) {
  const styles = useToolCardStyles();
  const { destructive } = useAppTheme().colors;
  return (
    <Animated.View
      entering={nativeMotionAnimations.fadeInQuick}
      exiting={nativeMotionAnimations.fadeOutQuick}
      testID="chat-generation-bar"
    >
      <View
        accessibilityLiveRegion="polite"
        style={[styles.card, { marginTop: 16 }]}
        testID="chat-activity"
      >
        <View style={styles.cardRow}>
          <AppIcon name="exclamationmark.circle" size={20} tintColor={destructive} />
          <Text style={[styles.cardTitle, styles.cardBody]}>{t.chat.generation.failed}</Text>
        </View>
        <View style={styles.buttons}>
          {onEdit ? (
            <PressableScale
              accessibilityLabel={t.chat.generation.editA11y}
              accessibilityRole="button"
              onPress={onEdit}
              style={styles.button}
              testID="chat-generation-edit"
            >
              <Text style={styles.buttonText}>{t.chat.generation.edit}</Text>
            </PressableScale>
          ) : null}
          {onRetry ? (
            <PressableScale
              accessibilityLabel={t.chat.generation.retryA11y}
              accessibilityRole="button"
              haptic
              onPress={onRetry}
              style={[styles.button, styles.buttonPrimary]}
              testID="chat-generation-retry"
            >
              <Text style={[styles.buttonText, styles.buttonPrimaryText]}>
                {t.chat.generation.retry}
              </Text>
            </PressableScale>
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
}
