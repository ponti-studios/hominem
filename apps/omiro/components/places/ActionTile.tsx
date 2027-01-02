import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';

/** One of the large buttons across the top of a card. */
export function ActionTile({
  disabled = false,
  icon,
  label,
  onPress,
  primary = false,
  testID,
}: {
  disabled?: boolean;
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
  testID: string;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles((theme) => ({
    action: {
      alignItems: 'center',
      backgroundColor: primary ? theme.colors.primary : theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      flex: 1,
      gap: 4,
      justifyContent: 'center',
      minHeight: 60,
    },
  }));
  return (
    <PressableScale
      accessibilityLabel={label}
      disabled={disabled}
      haptic
      onPress={onPress}
      style={styles.action}
      testID={testID}
    >
      <AppIcon
        name={icon}
        size={20}
        tintColor={primary ? colors.primaryForeground : colors.primaryText}
      />
      <AppText
        adjustsFontSizeToFit
        numberOfLines={1}
        tone={primary ? 'primaryForeground' : 'primaryText'}
        variant="label"
      >
        {label}
      </AppText>
    </PressableScale>
  );
}
