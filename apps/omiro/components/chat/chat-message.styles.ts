import type { Theme } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';

export function createChatMessageStyles(theme: Theme) {
  return {
    message: { width: '100%' as const },
    messageUser: { alignItems: 'flex-end' as const },
    messageAssistant: { alignItems: 'flex-start' as const },
    content: { gap: 8 },
    imageRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
    image: {
      width: 128,
      height: 128,
      borderCurve: 'continuous' as const,
      borderRadius: borderRadii.md,
      backgroundColor: theme.colors.card,
    },
    reasoningPanel: {
      backgroundColor: theme.colors.background,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      gap: 4,
      marginBottom: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    reasoningText: { ...theme.textVariants.mono, color: theme.colors.foreground, opacity: 0.8 },
    retryRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 4,
      alignSelf: 'flex-end' as const,
    },
    interruptedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
    // Sits on the green user bubble, where destructive red is unreadable.
    retryText: { color: theme.colors.primaryForeground, fontSize: 12, fontWeight: '600' as const },
    interruptedText: { color: theme.colors.tertiary, fontSize: 12 },
    userBubble: {
      backgroundColor: theme.colors.primary,
      borderRadius: theme.borderRadii.xl,
      borderBottomRightRadius: 6,
      maxWidth: '82%' as const,
      paddingHorizontal: 16,
      paddingVertical: 11,
    },
    assistantBubble: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.borderRadii.xl,
      borderBottomLeftRadius: 6,
      width: '100%' as const,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    continuous: { borderCurve: 'continuous' as const },
    userText: {
      color: theme.colors.primaryForeground,
      fontSize: 16,
      lineHeight: 24,
    },
    assistantText: {
      color: theme.colors.foreground,
      fontSize: 16,
      lineHeight: 25.6,
    },
  };
}

export type ChatMessageStyles = ReturnType<typeof createChatMessageStyles>;
