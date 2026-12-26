import { useState } from 'react';
import { View } from 'react-native';

import {
  SectionLabel,
  SettingsGroup,
  SettingsRow,
  SettingsSwitchRow,
} from '~/components/settings/SettingsRow';
import { SpeechModelRow } from '~/components/settings/SpeechModelRow';
import { Chip } from '~/components/ui/chip';
import {
  getAppearance,
  setAppearance,
  type AppearancePreference,
} from '~/services/system/appearance';
import { ensureNotificationPermission } from '~/services/tasks/notifications/expo-reminder-scheduler';
import {
  getMorningBriefEnabled,
  setMorningBriefEnabled,
} from '~/services/tasks/notifications/morning-brief';
import t from '~/translations';

const APPEARANCES: AppearancePreference[] = ['system', 'light', 'dark'];

export function PreferencesSection() {
  const [appearance, setAppearanceState] = useState(getAppearance);
  const [morningBrief, setMorningBriefState] = useState(getMorningBriefEnabled);

  const onMorningBriefChange = async (value: boolean) => {
    const allowed = !value || (await ensureNotificationPermission().catch(() => false));
    setMorningBriefState(value && allowed);
    setMorningBriefEnabled(value && allowed);
  };

  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>{t.settings.sections.preferences}</SectionLabel>
      <SettingsGroup>
        <SettingsRow
          accessory={
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {APPEARANCES.map((option) => (
                <Chip
                  key={option}
                  label={t.settings.appearance[option]}
                  onPress={() => {
                    setAppearanceState(option);
                    setAppearance(option);
                  }}
                  testID={`settings-appearance-${option}`}
                  tone={appearance === option ? 'selected' : 'tonal'}
                />
              ))}
            </View>
          }
          icon="circle.lefthalf.filled"
          label={t.settings.appearance.label}
        />
        <SettingsSwitchRow
          description={t.settings.morningBrief.description}
          icon="sun.max"
          label={t.settings.morningBrief.label}
          onValueChange={(value) => {
            void onMorningBriefChange(value);
          }}
          testID="settings-morning-brief"
          value={morningBrief}
        />
        <SpeechModelRow />
      </SettingsGroup>
    </View>
  );
}
