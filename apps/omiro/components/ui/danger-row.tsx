import { AppText } from '~/components/ui/app-text';
import { PressableRow } from '~/components/ui/pressable-row';

/** The row at the end of a screen that deletes or leaves what the screen is about. */
export function DangerRow({
  disabled = false,
  onPress,
  testID,
  title,
}: {
  disabled?: boolean;
  onPress: () => void;
  testID: string;
  title: string;
}) {
  return (
    <PressableRow
      accessibilityLabel={title}
      disabled={disabled}
      align="center"
      justify="center"
      minHeight={52}
      onPress={onPress}
      paddingHorizontal={14}
      testID={testID}
    >
      <AppText tone="destructiveText">{title}</AppText>
    </PressableRow>
  );
}
