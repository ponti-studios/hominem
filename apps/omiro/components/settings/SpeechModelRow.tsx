import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert } from 'react-native';

import { SettingsRow } from '~/components/settings/SettingsRow';
import { Chip } from '~/components/ui';
import VoiceTranscriberModule from '~/modules/voice-transcriber';
import t from '~/translations';

const QUERY_KEY = ['speech-model-status'] as const;

// The optional on-device speech model. Thames shares the same copy, so it can
// already be here, and removing it takes it from Thames too.
export function SpeechModelRow() {
  const queryClient = useQueryClient();
  const { data: status } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => VoiceTranscriberModule.getSpeechModelStatus(),
    // The disk is the truth, and another app can change it.
    staleTime: 0,
    // A download started on an earlier visit finishes without telling us.
    refetchInterval: (query) => (query.state.data === 'downloading' ? 2000 : false),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const download = useMutation({
    mutationFn: () => VoiceTranscriberModule.downloadSpeechModel(),
    onError: () => Alert.alert(t.settings.speechModel.downloadFailed),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => VoiceTranscriberModule.deleteSpeechModel(),
    onSettled: refresh,
  });

  const confirmRemove = () => {
    Alert.alert(t.settings.speechModel.removeTitle, t.settings.speechModel.removeMessage, [
      { text: t.settings.speechModel.cancel, style: 'cancel' },
      {
        text: t.settings.speechModel.remove,
        style: 'destructive',
        onPress: () => remove.mutate(),
      },
    ]);
  };

  const isDownloading = download.isPending || status === 'downloading';

  return (
    <SettingsRow
      accessory={
        isDownloading ? (
          <ActivityIndicator testID="settings-speech-model-downloading" />
        ) : status === 'ready' ? (
          <Chip
            label={t.settings.speechModel.remove}
            onPress={confirmRemove}
            testID="settings-speech-model-remove"
            tone="tonal"
          />
        ) : status === 'notDownloaded' ? (
          <Chip
            label={t.settings.speechModel.download}
            onPress={() => download.mutate()}
            testID="settings-speech-model-download"
            tone="tonal"
          />
        ) : null
      }
      description={
        status === 'ready'
          ? t.settings.speechModel.ready
          : isDownloading
            ? t.settings.speechModel.downloading
            : t.settings.speechModel.description
      }
      icon="waveform"
      label={t.settings.speechModel.label}
    />
  );
}
