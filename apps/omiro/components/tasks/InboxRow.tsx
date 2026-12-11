import { Pressable, Text } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';

interface InboxRowProps {
  count: number;
  onPress: () => void;
}

// The only trace of undated tasks on the Tasks tab: a count that opens triage.
// One Thing: a flat hairline row, icon plain at the left.
export function InboxRow({ count, onPress }: InboxRowProps) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 12,
      minHeight: 56,
      paddingVertical: 10,
    },
    label: {
      ...theme.textVariants.headline,
      color: theme.colors.foreground,
      flex: 1,
      fontWeight: '500',
    },
  }));
  return (
    <Pressable
      accessibilityLabel={`${count} to place`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
      testID="tasks-inbox-row"
    >
      <AppIcon name="tray" size={20} tintColor={mutedForeground} />
      <Text style={styles.label}>{`${count} to place`}</Text>
      <AppIcon name="chevron.right" size={16} tintColor={foreground} />
    </Pressable>
  );
}
