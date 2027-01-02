import type { Theme } from '~/components/theme';
import { borderRadii, fontFamilies } from '~/components/theme/tokens';

export function createChatMessageStyles(theme: Theme) {
  return {
    message: { width: '100%' as const },
    messageUser: { alignItems: 'flex-end' as const },
    messageAssistant: { alignItems: 'flex-start' as const },
    content: { gap: 8 },
    block: { width: '100%' as const, marginTop: 8 },
    imageRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
    image: {
      width: 128,
      height: 128,
      borderCurve: 'continuous' as const,
      borderRadius: borderRadii.md,
      backgroundColor: theme.colors.card,
    },
    file: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 12,
      borderCurve: 'continuous' as const,
      borderRadius: borderRadii.md,
      backgroundColor: theme.colors.card,
    },
    reasoningPanel: {
      gap: 4,
      marginBottom: 8,
      paddingVertical: 8,
    },
    reasoningText: { ...theme.textVariants.mono, color: theme.colors.foreground, opacity: 0.8 },
    retryRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 4,
      alignSelf: 'flex-start' as const,
    },
    interruptedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
    retryText: { color: theme.colors.destructiveText, fontSize: 12, fontWeight: '600' as const },
    interruptedText: { color: theme.colors.tertiary, fontSize: 12 },
    userBubble: {
      maxWidth: '84%' as const,
      backgroundColor: theme.colors.secondary,
      borderRadius: borderRadii.xl,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    assistantBubble: { width: '100%' as const },
    continuous: { borderCurve: 'continuous' as const },
    userText: {
      color: theme.colors.foreground,
      fontSize: 16,
      lineHeight: 23,
    },
    assistantText: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.serif,
      fontSize: 17,
      lineHeight: 27,
    },
  };
}

export type ChatMessageStyles = ReturnType<typeof createChatMessageStyles>;
