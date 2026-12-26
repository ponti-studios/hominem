import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Column, Row } from '~/components/ui/layout';
import { TextField } from '~/components/ui/text-field';
import t from '~/translations';

function getInitials(name: string, fallback: string): string {
  const source = name.trim() || fallback;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AccountIdentitySection({
  currentUserId,
  email,
  name,
  nameChanged,
  onNameChange,
  onSavePress,
  saveError,
  saveStatus,
}: {
  currentUserId: string | undefined;
  email: string | undefined;
  name: string;
  nameChanged: boolean;
  onNameChange: (name: string) => void;
  onSavePress: () => void;
  saveError: string | null;
  saveStatus: 'idle' | 'saving' | 'saved';
}) {
  const { popover: popoverColor, foreground: textPrimaryColor } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    avatar: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.borderRadii.xl,
      height: 52,
      width: 52,
    },
    nameField: { fontSize: 20, fontWeight: '600', letterSpacing: -0.2, padding: 0 },
  }));

  return (
    <View style={{ gap: 8 }}>
      <Row align="center" gap={12} paddingHorizontal={16}>
        <View style={[styles.avatar, { backgroundColor: popoverColor }]}>
          <AppText variant="cardTitle">{getInitials(name, email ?? '?')}</AppText>
        </View>
        <Column gap={2} fill>
          <TextField
            key={`name-${currentUserId ?? 'anonymous'}`}
            value={name}
            placeholder={t.settings.name.placeholder}
            returnKeyType="done"
            selectionColor={textPrimaryColor}
            cursorColor={textPrimaryColor}
            style={[styles.nameField, { borderWidth: 0, color: textPrimaryColor }]}
            onChangeText={onNameChange}
            onSubmitEditing={() => {
              if (nameChanged) {
                onSavePress();
              }
            }}
          />
          <AppText variant="footnote" tone="mutedForeground">
            {email ?? t.settings.emailMissing}
          </AppText>
        </Column>
      </Row>

      {nameChanged ? (
        <Column align="flex-start" paddingHorizontal={16}>
          <Button
            label={saveStatus === 'saving' ? t.settings.name.saving : t.settings.name.save}
            onPress={onSavePress}
            disabled={saveStatus === 'saving'}
            variant="secondary"
            size="sm"
          />
        </Column>
      ) : null}
      {saveStatus === 'saved' ? (
        <AppText paddingHorizontal={16} variant="footnote" tone="mutedForeground">
          {t.settings.name.saved}
        </AppText>
      ) : null}
      {saveError ? (
        <AppText paddingHorizontal={16} variant="footnote" tone="destructive">
          {saveError}
        </AppText>
      ) : null}
    </View>
  );
}
