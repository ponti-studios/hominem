import { VoiceOrb } from '@thecharlesponti/waveform-react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

type VoiceDockState = 'listening' | 'thinking' | 'speaking';

interface VoiceDockProps {
  state: VoiceDockState;
  onStop: () => void;
  onCancel?: () => void;
}

export function VoiceDock({ state, onStop, onCancel }: VoiceDockProps) {
  const { primary, primaryForeground, foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingLeft: 14 },
    label: { flex: 1 },
    stop: {
      alignItems: 'center',
      backgroundColor: theme.colors.primary,
      borderRadius: 20,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    stopBusy: { opacity: 0.5 },
    cancel: {
      alignItems: 'center',
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
  }));
  const isThinking = state === 'thinking';
  const label = {
    listening: t.inboxComposer.composer.voiceListening,
    thinking: t.inboxComposer.composer.voiceThinking,
    speaking: t.inboxComposer.composer.voiceSpeaking,
  }[state];
  const stopLabel =
    state === 'speaking'
      ? t.inboxComposer.composer.stopSpeakingA11y
      : t.inboxComposer.composer.sendVoiceA11y;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(label);
  }, [label]);

  return (
    <View style={styles.row} testID="voice-dock">
      <VoiceOrb size={36} state={state} testID="voice-dock-orb" tint={primary} />
      <AppText variant="callout" accessibilityLiveRegion="polite" style={styles.label}>
        {label}
      </AppText>
      {state === 'listening' && onCancel ? (
        <Pressable
          accessibilityLabel={t.inboxComposer.composer.cancelRecordingA11y}
          accessibilityRole="button"
          onPress={onCancel}
          style={styles.cancel}
          testID="voice-dock-cancel"
        >
          <AppIcon name="xmark" size={16} tintColor={foreground} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityLabel={stopLabel}
        accessibilityRole="button"
        accessibilityState={{ disabled: isThinking }}
        disabled={isThinking}
        onPress={onStop}
        style={[styles.stop, isThinking && styles.stopBusy]}
        testID="voice-dock-stop"
      >
        <AppIcon name="stop.fill" size={16} tintColor={primaryForeground} />
      </Pressable>
    </View>
  );
}
