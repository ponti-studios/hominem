import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Alert, View } from 'react-native';

import { SectionLabel, SettingsGroup, SettingsRow } from '~/components/settings/SettingsRow';
import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

const telegramConnectionKey = ['telegram', 'connection'] as const;

type TelegramConnection = {
  available?: boolean;
  configured?: boolean;
  connected?: boolean;
  accountId?: string;
};

function telegramDescription({
  isError,
  isPending,
  status,
}: {
  isError: boolean;
  isPending: boolean;
  status: TelegramConnection | undefined;
}) {
  if (isPending) {
    return t.settings.telegram.loading;
  }
  if (status?.connected) {
    return t.settings.telegram.connected;
  }
  if (status?.available === false) {
    return t.settings.telegram.unavailable;
  }
  if (status?.configured === false) {
    return t.settings.telegram.needsSetup;
  }
  if (isError) {
    return t.settings.telegram.errorMessage;
  }
  return t.settings.telegram.disconnected;
}

function showSetupAlert(accountId: string) {
  Alert.alert(t.settings.telegram.setupTitle, t.settings.telegram.setupMessage, [
    {
      text: t.settings.telegram.copyAccountId,
      onPress: () => Clipboard.setStringAsync(accountId),
    },
    { text: t.settings.telegram.ok },
  ]);
}

export function TelegramSection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { tertiary: tertiaryColor } = useAppTheme().colors;
  const styles = useStyles(() => ({
    disclosure: { paddingHorizontal: 16 },
  }));
  const connection = useQuery({
    queryKey: telegramConnectionKey,
    queryFn: async () => {
      const response = await client.api.telegram.connection.$get();
      return response.json();
    },
  });
  const link = useMutation({
    mutationFn: async () => {
      const response = await client.api.telegram.connection.link.$post();
      return response.json();
    },
    onSuccess: (result) => {
      if ('url' in result) {
        void Linking.openURL(result.url).catch(() =>
          Alert.alert(t.settings.telegram.errorTitle, t.settings.telegram.errorMessage),
        );
      }
      void queryClient.invalidateQueries({ queryKey: telegramConnectionKey });
    },
    onError: () => Alert.alert(t.settings.telegram.errorTitle, t.settings.telegram.errorMessage),
  });
  const unlink = useMutation({
    mutationFn: () => client.api.telegram.connection.$delete(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: telegramConnectionKey });
      Alert.alert(t.settings.telegram.unlinkedTitle, t.settings.telegram.unlinkedMessage);
    },
    onError: () => Alert.alert(t.settings.telegram.errorTitle, t.settings.telegram.errorMessage),
  });

  const status = connection.data;
  const startLink = () => {
    if (!status?.available) {
      return;
    }
    if (!status.configured) {
      showSetupAlert(status.accountId ?? '');
      return;
    }
    link.mutate();
  };

  const confirmUnlink = () => {
    Alert.alert(t.settings.telegram.unlinkTitle, t.settings.telegram.unlinkMessage, [
      { text: t.settings.telegram.cancel, style: 'cancel' },
      { text: t.settings.telegram.unlink, style: 'destructive', onPress: () => unlink.mutate() },
    ]);
  };

  const onPress = () => {
    if (status?.connected) {
      confirmUnlink();
      return;
    }
    startLink();
  };

  const description = telegramDescription({
    isError: connection.isError,
    isPending: connection.isPending,
    status,
  });
  const pending = connection.isPending || link.isPending || unlink.isPending;
  const canPress = status?.available ? onPress : undefined;

  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>{t.settings.telegram.section}</SectionLabel>
      <SettingsGroup>
        <SettingsRow
          icon="paperplane"
          label={t.settings.telegram.label}
          description={description}
          onPress={canPress}
          testID="settings-telegram-connection"
          accessory={
            pending ? (
              <ActivityIndicator size="small" color={tertiaryColor} />
            ) : status?.available ? (
              <AppIcon name="chevron.right" size={12} tintColor={tertiaryColor} />
            ) : null
          }
        />
      </SettingsGroup>
      <View>
        <AppText variant="caption1" tone="mutedForeground" style={styles.disclosure}>
          {t.settings.telegram.privacyDisclosure}
        </AppText>
      </View>
    </View>
  );
}
