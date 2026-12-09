import type { Theme } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';

// One Thing turns: plain text on the page ground, no bubbles. The mono
// speaker label does the wayfinding the bubble fills used to do.
export function createChatMessageStyles(theme: Theme) {
  return {
    message: { width: '100%' as const },
    messageUser: { alignItems: 'flex-start' as const },
    messageAssistant: { alignItems: 'flex-start' as const },
    whoUser: { ...theme.textVariants.overline, color: theme.colors.primary, marginBottom: 6 },
    whoAssistant: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
      marginBottom: 6,
    },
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
      maxWidth: '100%' as const,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    assistantBubble: {
      width: '100%' as const,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    continuous: { borderCurve: 'continuous' as const },
    userText: {
      color: theme.colors.primary,
      fontSize: 17,
      lineHeight: 26,
    },
    assistantText: {
      color: theme.colors.foreground,
      fontSize: 17,
      lineHeight: 26,
    },
  };
}

export type ChatMessageStyles = ReturnType<typeof createChatMessageStyles>;
