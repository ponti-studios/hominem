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
import Animated, { useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';

import { ComposerSendButton } from '~/components/composer/ComposerSendButton';
import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { easing, loop } from '~/components/theme/motion';
import { borderRadii } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { Column, Row } from '~/components/ui/layout';
import { useElapsedTimer } from '~/components/voice/useElapsedTimer';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import t from '~/translations';

interface VoiceRecordingPanelProps {
  capture?: { paused: boolean; togglePause: () => void };
  startedAt: number | null;
  onCancel: () => void;
  onDone: () => void;
  doneAccessibilityLabel?: string;
  liveTranscript?: string;
  isTranscribing?: boolean;
}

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
    panel: { gap: 8, width: '100%' },
    transcript: { maxHeight: 96, paddingHorizontal: 12, paddingTop: 8 },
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
    dot: {
      backgroundColor: theme.colors.destructive,
      borderRadius: borderRadii.md,
      height: 10,
      width: 10,
    },
    timer: { fontFamily: fontFamilies.numeric, fontVariant: ['tabular-nums'], minWidth: 36 },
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
    if (paused) {
      return { opacity: 0.4 };
    }
    if (reducedMotion) {
      return { opacity: 1 };
    }
    return {
      opacity: withRepeat(
        withTiming(0.3, { duration: loop.voice, easing: easing.breathe }),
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
      <Column padding={8} gap={12} testID="voice-dock">
        <Column align="center" justify="center">
          <VoiceOrb
            input={{ kind: 'microphone' }}
            size={88}
            state="listening"
            testID="voice-recording-orb"
            tint={primary}
          />
        </Column>
        <View style={styles.row}>
          <Row gap={10} align="center" fill>
            <Animated.View style={[styles.dot, dotOpacity]} />
            <AppText variant="headline" style={styles.timer}>
              {elapsed}
            </AppText>
          </Row>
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
      </Column>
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
        <Row gap={10} align="center" fill>
          <Animated.View style={[styles.dot, dotOpacity]} />
          <AppText variant="headline" style={styles.timer}>
            {elapsed}
          </AppText>
          <Column align="center" justify="center" fill>
            <VoiceOrb
              input={{ kind: 'microphone' }}
              size={44}
              state="listening"
              testID="voice-dictation-orb"
              tint={primary}
            />
          </Column>
        </Row>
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
          <AppText variant="callout">{liveTranscript}</AppText>
        </ScrollView>
      ) : null}
      {controls}
    </View>
  );
}
