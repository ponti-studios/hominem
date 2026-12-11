import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';

// Shown in place of the Today list once everything planned for today is done.
// One Thing: a flat line, no card — the tick sits in an accent-ringed circle.
export function TodayClearCard() {
  const { primary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: 14,
      paddingVertical: 16,
    },
    mark: {
      alignItems: 'center',
      backgroundColor: theme.colors.accent,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.pill,
      borderWidth: 1,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    label: { ...theme.textVariants.headline, color: theme.colors.foreground, fontWeight: '500' },
  }));
  return (
    <View style={styles.row} testID="tasks-today-clear">
      <View style={styles.mark}>
        <AppIcon name="checkmark" size={18} tintColor={primary} />
      </View>
      <Text style={styles.label}>All done for today</Text>
    </View>
  );
}
