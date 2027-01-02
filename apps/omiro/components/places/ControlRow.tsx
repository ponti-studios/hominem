import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { PressableRow } from '~/components/ui/pressable-row';

interface ControlRowProps {
  children?: ReactNode;
  divider?: boolean;
  hint?: string;
  onPress?: () => void;
  subtitle?: string;
  testID?: string;
  title: string;
}

/**
 * A list row with its own control at the end. `NativeListRow` is one accessibility element, which
 * would hide a switch or button inside it from VoiceOver, so here the text and control are siblings.
 */
export function ControlRow({
  children,
  divider = false,
  hint,
  onPress,
  subtitle,
  testID,
  title,
}: ControlRowProps) {
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      borderTopColor: theme.colors.border,
      borderTopWidth: divider ? 1 : 0,
      flexDirection: 'row',
      minHeight: 52,
      paddingRight: 16,
    },
    text: { flex: 1, gap: 2, minWidth: 0, paddingHorizontal: 16, paddingVertical: 12 },
  }));
  const text = (
    <>
      <AppText>{title}</AppText>
      {subtitle ? (
        <AppText tone="mutedForeground" variant="footnote">
          {subtitle}
        </AppText>
      ) : null}
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <PressableRow
          accessibilityHint={hint}
          accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
          onPress={onPress}
          style={styles.text}
          testID={testID}
        >
          {text}
        </PressableRow>
      ) : (
        <View accessible style={styles.text} testID={testID}>
          {text}
        </View>
      )}
      {children}
    </View>
  );
}
