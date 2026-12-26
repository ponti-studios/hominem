import { useAppTheme } from '~/components/theme';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

export function ActionIconButton({
  disabled = false,
  icon,
  isDestructive = false,
  onPress,
}: {
  disabled?: boolean;
  icon: IconName;
  isDestructive?: boolean;
  onPress: () => void;
}) {
  const { destructive, tertiary } = useAppTheme().colors;
  return (
    <IconButton
      accessibilityLabel={icon}
      disabled={disabled}
      onPress={onPress}
      size="md"
      style={{ height: 36, width: 36 }}
      variant="plain"
    >
      <AppIcon name={icon} size={18} tintColor={isDestructive ? destructive : tertiary} />
    </IconButton>
  );
}
