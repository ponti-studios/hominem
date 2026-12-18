import { VoiceOrb } from '@thecharlesponti/waveform-react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

type VoiceDockState = 'listening' | 'thinking' | 'speaking';

interface VoiceDockProps {
  state: VoiceDockState;
  onStop: () => void;
  // Throw the recording away without sending it. Only offered while listening.
  onCancel?: () => void;
}

// Voice mode on the chat screen: the composer's one-line stand-in while you
// talk. The rotating orb (ported from Thames), what is happening, and one
// round button. Stopping sends the transcript into the chat as your message;
// there is no separate talk screen.
export function VoiceDock({ state, onStop, onCancel }: VoiceDockProps) {
  const { primary, primaryForeground, foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingLeft: 14 },
    label: { color: theme.colors.foreground, flex: 1, fontSize: 16 },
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

  // The dock changes what it is doing without moving focus, so say it out loud for VoiceOver.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(label);
  }, [label]);

  return (
    <View style={styles.row} testID="voice-dock">
      <VoiceOrb size={36} state={state} testID="voice-dock-orb" tint={primary} />
      <Text accessibilityLiveRegion="polite" style={styles.label}>
        {label}
      </Text>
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
