import type { ReactNode } from 'react';
import {
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';

interface ListRowProps {
  accessibilityActions?: AccessibilityActionInfo[];
  accessibilityLabel: string;
  actionTestID?: string;
  divider?: boolean;
  leading?: ReactNode;
  leadingAlign?: 'center' | 'top';
  leadingStyle?: StyleProp<ViewStyle>;
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  onLongPress?: () => void;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  subtitle?: string | null;
  testID?: string;
  title: string;
  titleNumberOfLines?: number;
  titleStyle?: StyleProp<TextStyle>;
  trailing?: ReactNode;
}

export function ListRow({
  accessibilityActions,
  accessibilityLabel,
  actionTestID,
  divider = true,
  leading,
  leadingAlign = 'center',
  leadingStyle,
  onAccessibilityAction,
  onLongPress,
  onPress,
  style,
  subtitle,
  testID,
  title,
  titleNumberOfLines = 2,
  titleStyle,
  trailing,
}: ListRowProps) {
  const styles = useStyles((currentTheme) => ({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 56,
      borderBottomWidth: 1,
      borderBottomColor: currentTheme.colors.border,
      paddingHorizontal: 2,
      paddingVertical: 8,
    } satisfies ViewStyle,
    rowFlat: { borderBottomWidth: 0 } satisfies ViewStyle,
    leading: { width: 24 } satisfies ViewStyle,
    alignTop: { alignSelf: 'flex-start' } satisfies ViewStyle,
    content: { flex: 1, gap: 2, minWidth: 0 } satisfies ViewStyle,
  }));
  return (
    <PressableRow
      accessibilityActions={accessibilityActions}
      accessibilityLabel={accessibilityLabel}
      onAccessibilityAction={onAccessibilityAction}
      onLongPress={onLongPress}
      onPress={onPress}
      style={[styles.row, !divider && styles.rowFlat, style]}
      testID={testID ?? actionTestID}
    >
      {leading ? (
        <View style={[styles.leading, leadingAlign === 'top' && styles.alignTop, leadingStyle]}>
          {leading}
        </View>
      ) : null}
      <View style={[styles.content, leadingAlign === 'top' && styles.alignTop]}>
        <AppText
          variant="body"
          ellipsizeMode="tail"
          numberOfLines={titleNumberOfLines}
          style={titleStyle}
        >
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption1" tone="mutedForeground" ellipsizeMode="tail" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing ? (
        <Column align="center" justify="center">
          {trailing}
        </Column>
      ) : null}
    </PressableRow>
  );
}
