import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { PressableRow } from '~/components/ui/pressable-row';

interface InboxRowProps {
  count: number;
  onPress: () => void;
}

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
    label: { flex: 1, fontWeight: '500' },
  }));
  return (
    <PressableRow
      accessibilityLabel={`${count} to place`}
      onPress={onPress}
      style={styles.row}
      testID="tasks-inbox-row"
    >
      <AppIcon name="tray" size={20} tintColor={mutedForeground} />
      <AppText variant="headline" style={styles.label}>{`${count} to place`}</AppText>
      <AppIcon name="chevron.right" size={16} tintColor={foreground} />
    </PressableRow>
  );
}
