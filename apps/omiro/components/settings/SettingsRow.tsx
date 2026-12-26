import type { ReactNode } from 'react';
import { Switch, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { Row, Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { Surface } from '~/components/ui/surface';

function useSettingsRowStyles() {
  return useStyles(() => ({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 6,
    },
    iconSlot: { width: 24, alignItems: 'center' },
    switchSlot: { height: 31, justifyContent: 'center' },
    staticRow: { paddingHorizontal: 16 },
    pressableRow: { paddingHorizontal: 16 },
    group: { marginHorizontal: 16, paddingVertical: 4 },
    sectionLabel: { paddingHorizontal: 16 },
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
  icon: IconName;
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
      <Row gap={10} align="center" fill>
        <View style={styles.iconSlot}>
          <AppIcon
            name={icon}
            size={18}
            tintColor={destructive ? destructiveColor : tertiaryColor}
          />
        </View>
        <Column gap={2} fill>
          <AppText variant="callout" style={{ color: labelColor }}>
            {label}
          </AppText>
          {description ? (
            <AppText variant="footnote" tone="mutedForeground">
              {description}
            </AppText>
          ) : null}
        </Column>
      </Row>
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
    <PressableRow onPress={onPress} style={styles.pressableRow} testID={testID}>
      {content}
    </PressableRow>
  );
}

export function SettingsSwitchRow({
  icon,
  label,
  description,
  value,
  onValueChange,
  testID,
}: {
  icon: IconName;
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
  return (
    <Surface radius="sm" shadow={false} style={styles.group}>
      {children}
    </Surface>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const styles = useSettingsRowStyles();
  return (
    <AppText variant="overline" tone="mutedForeground" style={styles.sectionLabel}>
      {children}
    </AppText>
  );
}
