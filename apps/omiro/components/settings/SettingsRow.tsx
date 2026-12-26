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
    iconSlot: { width: 24, alignItems: 'center' },
    switchSlot: { height: 31, justifyContent: 'center' },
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
    <Row
      align="center"
      justify="space-between"
      gap={12}
      paddingVertical={6}
      style={{ minHeight: 44 }}
    >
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
    </Row>
  );

  if (!onPress) {
    return (
      <Column paddingHorizontal={16} testID={testID}>
        {content}
      </Column>
    );
  }

  return (
    <PressableRow paddingHorizontal={16} onPress={onPress} testID={testID}>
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
  return (
    <Surface marginHorizontal={16} paddingVertical={4} radius="sm" shadow={false}>
      {children}
    </Surface>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return (
    <AppText paddingHorizontal={16} variant="overline" tone="mutedForeground">
      {children}
    </AppText>
  );
}
