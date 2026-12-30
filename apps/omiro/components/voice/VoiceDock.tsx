import { VoiceOrb } from '@thecharlesponti/waveform-react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { Row } from '~/components/ui/layout';
import t from '~/translations';

type VoiceDockState = 'listening' | 'thinking' | 'speaking';

interface VoiceDockProps {
  state: VoiceDockState;
  onStop: () => void;
  onCancel?: () => void;
  paused?: boolean;
  onTogglePause?: () => void;
}

export function VoiceDock({
  state,
  onStop,
  onCancel,
  paused = false,
  onTogglePause,
}: VoiceDockProps) {
  const { primary, primaryForeground, foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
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
  const isPaused = state === 'speaking' && paused;
  const label = isPaused
    ? t.inboxComposer.composer.voicePaused
    : {
        listening: t.inboxComposer.composer.voiceListening,
        thinking: t.inboxComposer.composer.voiceThinking,
        speaking: t.inboxComposer.composer.voiceSpeaking,
      }[state];
  const stopLabel =
    state === 'speaking'
      ? t.inboxComposer.composer.stopSpeakingA11y
      : t.inboxComposer.composer.sendVoiceA11y;
  const pauseLabel = isPaused
    ? t.inboxComposer.composer.resumeSpeakingA11y
    : t.inboxComposer.composer.pauseSpeakingA11y;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(label);
  }, [label]);

  return (
    <Row align="center" gap={12} paddingLeft={14} testID="voice-dock">
      <VoiceOrb
        size={36}
        state={isPaused ? 'idle' : state}
        testID="voice-dock-orb"
        tint={primary}
      />
      <AppText fill variant="callout" accessibilityLiveRegion="polite">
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
      {state === 'speaking' && onTogglePause ? (
        <Pressable
          accessibilityLabel={pauseLabel}
          accessibilityRole="button"
          onPress={onTogglePause}
          style={styles.cancel}
          testID="voice-dock-pause"
        >
          <AppIcon name={isPaused ? 'play.fill' : 'pause.fill'} size={16} tintColor={foreground} />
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
    </Row>
  );
}
