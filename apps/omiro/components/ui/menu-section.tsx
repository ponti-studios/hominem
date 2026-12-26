import { View } from 'react-native';

import { useAppTheme } from '~/components/theme';
import type { ActionMenuItem, ActionMenuSection } from '~/components/ui/action-menu';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { PressableRow } from '~/components/ui/pressable-row';

/** A titled group of icon-and-label choices, with a checkmark on the ones that are on. */
export function MenuSection<Item extends ActionMenuItem>({
  section,
  onSelect,
  inset,
  testID,
}: {
  section: Omit<ActionMenuSection, 'items'> & { items: Item[] };
  onSelect: (item: Item) => void;
  /** Horizontal padding of the title and rows. */
  inset: number;
  testID?: string;
}) {
  const { destructive } = useAppTheme().colors;

  return (
    <View>
      {section.title ? (
        <AppText
          paddingBottom={4}
          paddingHorizontal={inset}
          paddingTop={12}
          tone="mutedForeground"
          variant="overline"
        >
          {section.title}
        </AppText>
      ) : null}
      {section.items.map((item) => (
        <PressableRow
          accessibilityLabel={item.label}
          accessibilityState={{ disabled: item.disabled, selected: item.isOn }}
          align="center"
          disabled={item.disabled}
          gap={14}
          key={item.key}
          minHeight={52}
          onPress={() => onSelect(item)}
          paddingHorizontal={inset}
          row
          testID={testID ? `${testID}-${item.key}` : undefined}
        >
          <AppIcon
            name={item.icon}
            size={22}
            tintColor={item.destructive ? destructive : undefined}
          />
          <AppText fill tone={item.destructive ? 'destructive' : 'foreground'} variant="headline">
            {item.label}
          </AppText>
          {item.isOn ? <AppIcon name="checkmark" size={18} /> : null}
        </PressableRow>
      ))}
    </View>
  );
}
