import type { ChatMessageItem } from '@hominem/chat';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAppTheme } from '~/components/theme';
import { AppLogo } from '~/components/ui/app-logo';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

import { useToolCardStyles } from './chat-card.styles';
import { ChatReasoningSheet } from './chat-reasoning-sheet';
import { ShimmerText } from './chat-thinking-indicator';

// The model's reasoning, as one quiet line above the reply. Tapping it opens the
// full text in a sheet, so the page stays about the answer.
export function MessageReasoning({ message }: { message: ChatMessageItem }) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useToolCardStyles();
  const [open, setOpen] = useState(false);
  const reasoning = message.reasoning?.trim();
  if (message.role.toLowerCase() === 'user' || !reasoning) {
    return null;
  }

  return (
    <View style={styles.toolCalls}>
      <Pressable
        accessibilityLabel={t.chat.reasoning.a11y}
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={styles.step}
        testID="message-reasoning"
      >
        <AppLogo width={16} />
        {message.isStreaming ? (
          <ShimmerText label={t.chat.reasoning.thinking} style={styles.stepText} />
        ) : (
          <Text style={styles.stepText}>{t.chat.reasoning.title}</Text>
        )}
        <AppIcon name="chevron.right" size={11} tintColor={mutedForeground} />
      </Pressable>
      {open ? <ChatReasoningSheet reasoning={reasoning} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
