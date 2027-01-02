import { AppText } from '~/components/ui/app-text';
import { GroupRow } from '~/components/ui/screen-kit';

// Without a limit a long value would squeeze the label out of the row.
const valueWidth = { maxWidth: '65%' } as const;

/** A label with its current value, which opens whatever changes it. */
export function ValueRow({
  label,
  onPress,
  testID,
  value,
}: {
  label: string;
  onPress?: () => void;
  testID: string;
  value: string;
}) {
  return (
    <GroupRow
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      testID={testID}
      title={label}
      trailing={
        <AppText numberOfLines={1} style={valueWidth} tone="mutedForeground" variant="subhead">
          {value}
        </AppText>
      }
      trailingIcon={onPress ? 'chevron' : undefined}
    />
  );
}
