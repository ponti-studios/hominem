import type { SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Switch, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';

function useSettingsRowStyles() {
  return useStyles((theme) => ({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 6,
    },
    rowContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    // Fixed-width slot so every row's label starts at the same x; SF Symbol
    // glyphs render at their own widths and would otherwise jitter the text.
    iconSlot: { width: 24, alignItems: 'center' },
    labelContent: { flex: 1, gap: 2 },
    // Explicit line heights keep the glyph box tight and predictable, so the
    // label's optical center matches the row's geometric center (and any
    // centered accessory, like a switch).
    label: { fontSize: 16, lineHeight: 20 },
    description: { fontSize: 13, lineHeight: 17, color: theme.colors.mutedForeground },
    switchSlot: { height: 31, justifyContent: 'center' },
    staticRow: { paddingHorizontal: 16 },
    pressableRow: { paddingHorizontal: 16 },
    // An inset grouped card, the way system Settings groups its rows.
    group: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 6,
      marginHorizontal: 16,
      paddingVertical: 4,
    },
    sectionLabel: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
      paddingHorizontal: 16,
    },
  }));
}

export function SettingsRow({
  icon,
  label,
  description,
  onPress,
  accessory,
  destructive,
  testID,
}: {
  icon: SFSymbol;
  label: string;
  description?: string;
  onPress?: () => void;
  accessory?: ReactNode;
  destructive?: boolean;
  testID?: string;
}) {
  const {
    destructive: destructiveColor,
    foreground: textPrimaryColor,
    tertiary: tertiaryColor,
  } = useAppTheme().colors;
  const styles = useSettingsRowStyles();

  const labelColor = destructive ? destructiveColor : textPrimaryColor;

  const content = (
    <View style={[styles.row, { minHeight: 44 }]}>
      <View style={styles.rowContent}>
        <View style={styles.iconSlot}>
          <AppIcon
            name={icon}
            size={18}
            tintColor={destructive ? destructiveColor : tertiaryColor}
          />
        </View>
        <View style={styles.labelContent}>
          <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}
        </View>
      </View>
      {accessory}
    </View>
  );

  if (!onPress) {
    return (
      <View testID={testID} style={styles.staticRow}>
        {content}
      </View>
    );
  }

  return (
    <PressableScale onPress={onPress} scale={0.98} style={styles.pressableRow} testID={testID}>
      {content}
    </PressableScale>
  );
}

// A settings row with an on/off switch. The switch lives in a fixed-height
// slot centered against the label stack, so switch and label share one
// vertical center in every section that uses this row.
export function SettingsSwitchRow({
  icon,
  label,
  description,
  value,
  onValueChange,
  testID,
}: {
  icon: SFSymbol;
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  testID?: string;
}) {
  const styles = useSettingsRowStyles();
  return (
    <SettingsRow
      accessory={
        <View style={styles.switchSlot}>
          <Switch onValueChange={onValueChange} testID={testID} value={value} />
        </View>
      }
      description={description}
      icon={icon}
      label={label}
    />
  );
}

export function SettingsGroup({ children }: { children: ReactNode }) {
  const styles = useSettingsRowStyles();
  return <View style={styles.group}>{children}</View>;
}

export function SectionLabel({ children }: { children: string }) {
  const styles = useSettingsRowStyles();
  return <Text style={styles.sectionLabel}>{children}</Text>;
}
