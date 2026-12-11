import { useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';

// The look of everything that happens on the way to a reply: quiet one-line
// steps, and the one card that stops to ask.
export function useToolCardStyles() {
  return useStyles((theme) => ({
    toolCalls: { alignSelf: 'stretch', gap: 6, marginBottom: 10 },
    step: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7 },
    stepText: { color: theme.colors.mutedForeground, fontSize: 14, fontWeight: '500' },
    failedText: { color: theme.colors.destructiveText },
    trail: {
      borderLeftColor: theme.colors.border,
      borderLeftWidth: 2,
      gap: 2,
      marginLeft: 6,
      marginTop: 6,
      paddingLeft: 13,
    },
    detail: { color: theme.colors.mutedForeground, fontSize: 13, lineHeight: 19 },
    struck: { textDecorationLine: 'line-through' },
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderRadius: borderRadii.xl,
      borderWidth: 1,
      gap: 14,
      padding: 14,
    },
    cardRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    cardBody: { flex: 1, gap: 2, minWidth: 0 },
    cardTitle: { color: theme.colors.foreground, fontSize: 15, fontWeight: '600' },
    buttons: { flexDirection: 'row', gap: 8 },
    button: {
      alignItems: 'center',
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderRadius: borderRadii.md,
      borderWidth: 1,
      flex: 1,
      height: 40,
      justifyContent: 'center',
    },
    buttonPrimary: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    buttonText: { color: theme.colors.foreground, fontSize: 15, fontWeight: '600' },
    buttonPrimaryText: { color: theme.colors.primaryForeground },
    disabled: { opacity: 0.5 },
  }));
}
