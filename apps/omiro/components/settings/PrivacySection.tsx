import { StyleSheet, View } from 'react-native';

import { SectionLabel, SettingsGroup, SettingsSwitchRow } from '~/components/settings/SettingsRow';
import t from '~/translations';

export function PrivacySection({
  appLock,
  onAppLockChange,
  onPreventScreenshotsChange,
  preventScreenshots,
}: {
  appLock: boolean;
  onAppLockChange: (value: boolean) => void;
  onPreventScreenshotsChange: (value: boolean) => void;
  preventScreenshots: boolean;
}) {
  return (
    <View style={styles.privacySection}>
      <SectionLabel>{t.settings.sections.privacy}</SectionLabel>
      <SettingsGroup>
        <SettingsSwitchRow
          icon="faceid"
          label={t.settings.lockWithFaceId}
          onValueChange={onAppLockChange}
          value={appLock}
        />
        <SettingsSwitchRow
          icon="eye.slash"
          label={t.settings.preventScreenshots}
          onValueChange={onPreventScreenshotsChange}
          value={preventScreenshots}
        />
      </SettingsGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  privacySection: { gap: 8 },
});
