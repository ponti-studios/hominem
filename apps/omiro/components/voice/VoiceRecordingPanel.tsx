import { VoiceOrb } from '@thecharlesponti/waveform-react-native';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { ComposerSendButton } from '~/components/composer/ComposerSendButton';
import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';
import { useElapsedTimer } from '~/components/voice/useElapsedTimer';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import t from '~/translations';

interface VoiceRecordingPanelProps {
  capture?: { paused: boolean; togglePause: () => void };
  startedAt: number | null;
  onCancel: () => void;
  onDone: () => void;
  doneAccessibilityLabel?: string;
  /** The words so far, when they can be worked out while recording. */
  liveTranscript?: string;
  /** Recording is over and the final text is on its way. */
  isTranscribing?: boolean;
}

// Keep the transcript mounted while capture gives way to transcription.
// Chat sends directly. Dictation returns the words to the editable draft.
export function VoiceRecordingPanel({
  capture,
  startedAt,
  onCancel,
  onDone,
  doneAccessibilityLabel,
  liveTranscript,
  isTranscribing = false,
}: VoiceRecordingPanelProps) {
  const { foreground, primary, primaryForeground } = useAppTheme().colors;
  const transcriptRef = useRef<ScrollViewInstance>(null);
  const styles = useStyles((theme) => ({
    capture: { padding: 8, gap: 12 },
    orbRow: { alignItems: 'center', justifyContent: 'center' },
    panel: { gap: 8, width: '100%' },
    // About four lines, then it scrolls to keep the newest words in view.
    transcript: { maxHeight: 96, paddingHorizontal: 12, paddingTop: 8 },
    transcriptText: { color: theme.colors.foreground, fontSize: 16, lineHeight: 22 },
    transcribing: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      height: 44,
      justifyContent: 'center',
    },
    transcribingText: { color: theme.colors.mutedForeground, fontSize: 15 },
    row: { alignItems: 'center', flexDirection: 'row', gap: 10, width: '100%' },
    cancel: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: borderRadii.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    status: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10 },
    dot: {
      backgroundColor: theme.colors.destructive,
      borderRadius: borderRadii.md,
      height: 10,
      width: 10,
    },
    timer: {
      color: theme.colors.foreground,
      fontSize: 15,
      fontVariant: ['tabular-nums'],
      fontWeight: '600',
      minWidth: 36,
    },
    meter: { alignItems: 'center', flex: 1, justifyContent: 'center' },
    stop: {
      alignItems: 'center',
      backgroundColor: theme.colors.primary,
      borderRadius: borderRadii.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
  }));
  const elapsed = useElapsedTimer(startedAt, capture?.paused);
  const reducedMotion = useReducedMotion();
  const paused = capture?.paused;
  const statusLabel = paused
    ? t.inboxComposer.composer.voicePaused
    : t.inboxComposer.composer.voiceListening;
  const showCaptureStatus = capture !== undefined && !liveTranscript && !isTranscribing;
  const pauseIcon = paused ? 'play.fill' : 'pause.fill';
  const pauseAccessibilityLabel = paused
    ? t.inboxComposer.composer.resumeRecordingA11y
    : t.inboxComposer.composer.pauseRecordingA11y;

  useEffect(() => {
    if (paused !== undefined && !isTranscribing) {
      AccessibilityInfo.announceForAccessibility(statusLabel);
    }
  }, [paused, isTranscribing, statusLabel]);

  const dotOpacity = useAnimatedStyle(() => {
    // Reduced Motion: the recording dot stays solid instead of pulsing.
    if (paused) {
      return { opacity: 0.4 };
    }
    if (reducedMotion) {
      return { opacity: 1 };
    }
    return {
      opacity: withRepeat(
        withTiming(0.3, { duration: 700, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      ),
    };
  });

  let controls: ReactNode;
  if (isTranscribing) {
    controls = (
      <View style={styles.transcribing} testID="composer-transcribing">
        <VoiceOrb size={32} state="thinking" testID="voice-transcribing-orb" tint={primary} />
        <Text style={styles.transcribingText}>{t.inboxComposer.composer.transcribing}</Text>
      </View>
    );
  } else if (capture) {
    controls = (
      <View style={styles.capture} testID="voice-dock">
        <View style={styles.orbRow}>
          <VoiceOrb
            input={{ kind: 'microphone' }}
            size={88}
            state="listening"
            testID="voice-recording-orb"
            tint={primary}
          />
        </View>
        <View style={styles.row}>
          <View style={styles.status}>
            <Animated.View style={[styles.dot, dotOpacity]} />
            <Text style={styles.timer}>{elapsed}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.inboxComposer.composer.cancelRecordingA11y}
            onPress={onCancel}
            style={[styles.cancel, { borderRadius: 22 }]}
            testID="voice-dock-cancel"
          >
            <AppIcon name="trash" size={18} tintColor={foreground} />
          </Pressable>
          <ComposerSendButton
            size={44}
            icon={pauseIcon}
            accessibilityLabel={pauseAccessibilityLabel}
            onPress={capture.togglePause}
            testID="voice-dock-pause"
          />
          <ComposerSendButton
            size={44}
            icon="arrow.up"
            accessibilityLabel={t.inboxComposer.composer.sendVoiceA11y}
            onPress={onDone}
            testID="voice-dock-stop"
          />
        </View>
      </View>
    );
  } else {
    controls = (
      <View style={styles.row}>
        <Pressable
          accessibilityLabel={t.inboxComposer.composer.cancelRecordingA11y}
          accessibilityRole="button"
          onPress={onCancel}
          style={styles.cancel}
          testID="composer-cancel-recording-button"
        >
          <AppIcon name="xmark" size={18} tintColor={foreground} />
        </Pressable>
        <View style={styles.status}>
          <Animated.View style={[styles.dot, dotOpacity]} />
          <Text style={styles.timer}>{elapsed}</Text>
          <View style={styles.meter}>
            <VoiceOrb
              input={{ kind: 'microphone' }}
              size={44}
              state="listening"
              testID="voice-dictation-orb"
              tint={primary}
            />
          </View>
        </View>
        <Pressable
          accessibilityLabel={doneAccessibilityLabel ?? t.inboxComposer.composer.stopVoiceInputA11y}
          accessibilityRole="button"
          onPress={onDone}
          style={styles.stop}
          testID="composer-stop-recording-button"
        >
          <AppIcon name="checkmark" size={18} tintColor={primaryForeground} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.panel}>
      {showCaptureStatus ? (
        <Text style={[styles.transcript, styles.transcribingText]}>{statusLabel}</Text>
      ) : null}
      {liveTranscript ? (
        <ScrollView
          onContentSizeChange={() => transcriptRef.current?.scrollToEnd({ animated: false })}
          ref={transcriptRef}
          style={styles.transcript}
          testID="composer-live-transcript"
        >
          <Text style={styles.transcriptText}>{liveTranscript}</Text>
        </ScrollView>
      ) : null}
      {controls}
    </View>
  );
}
