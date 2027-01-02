import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';

/** A row that is in or out, saved as soon as it is tapped. */
export function CheckRow({
  busy,
  checked,
  onToggle,
  subtitle,
  testID,
  title,
}: {
  busy: boolean;
  checked: boolean;
  onToggle: () => void;
  subtitle?: string;
  testID: string;
  title: string;
}) {
  const { primary } = useAppTheme().colors;
  return (
    <PressableRow
      accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
      accessibilityRole="checkbox"
      accessibilityState={{ busy, checked }}
      align="center"
      gap={12}
      minHeight={52}
      onPress={busy ? undefined : onToggle}
      paddingHorizontal={14}
      paddingVertical={8}
      row
      testID={testID}
    >
      <Column fill gap={1} minWidth={0}>
        <AppText numberOfLines={1}>{title}</AppText>
        {subtitle ? (
          <AppText numberOfLines={1} tone="mutedForeground" variant="footnote">
            {subtitle}
          </AppText>
        ) : null}
      </Column>
      {checked ? <AppIcon name="checkmark" size={18} tintColor={primary} /> : null}
    </PressableRow>
  );
}
