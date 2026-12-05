import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';

// Shown in place of the Today list once everything planned for today is done.
export function TodayClearCard() {
  const { primaryForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    card: {
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      flexDirection: 'row',
      gap: 14,
      paddingHorizontal: 16,
      paddingVertical: 22,
    },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.primary,
      borderCurve: 'continuous',
      borderRadius: borderRadii.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    label: { ...theme.textVariants.title2, color: theme.colors.foreground },
  }));
  return (
    <View style={styles.card} testID="tasks-today-clear">
      <View style={styles.tile}>
        <AppIcon name="checkmark" size={24} tintColor={primaryForeground} />
      </View>
      <Text style={styles.label}>All done for today</Text>
    </View>
  );
}
