import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';

import {
  getPlaybackSnapshot,
  stopAudioReply,
  subscribePlayback,
} from '~/components/media/audio-playback.service';
import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { InlineErrorBanner } from '~/components/ui/InlineErrorBanner';
import { Surface } from '~/components/ui/surface';
import { VoiceDock } from '~/components/voice/VoiceDock';
import { VoiceRecordingPanel } from '~/components/voice/VoiceRecordingPanel';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { nativeMotionAnimations } from '~/services/motion/native-motion';
import { useOutbox } from '~/services/outbox/expo/outbox-provider';
import { markVoiceTiming } from '~/services/voice-timing';

import type { ComposerProps, ComposerSubmitKind } from './composer.types';
import { ComposerAttachmentRow } from './ComposerAttachmentRow';
import { ComposerProvider } from './ComposerContext';
import { ComposerInput } from './ComposerInput';
import { ComposerPlusButton } from './ComposerPlusButton';
import { getComposerSubmissionConfig } from './composerSubmission.helpers';
import { ComposerTrailingAction } from './ComposerTrailingAction';
import { ReplyActions, ReplyStatus } from './ReplyControls';
import { useComposerController } from './useComposerController';
import { useComposerSubmission } from './useComposerSubmission';
import { useComposerWrap } from './useComposerWrap';
import { useReplySteering } from './useReplySteering';
import { getVoiceComposerErrorPresentation } from './voiceComposerInput.helpers';

export type { ComposerProps } from './composer.types';

type PlaybackState = ReturnType<typeof getPlaybackSnapshot>;
type VoiceController = ReturnType<typeof useComposerController>['voice'];
type WrapState = ReturnType<typeof useComposerWrap>;

function getBannerMotion(reducedMotion: boolean) {
  return {
    layout: reducedMotion ? undefined : nativeMotionAnimations.layoutQuick,
    entering: reducedMotion
      ? nativeMotionAnimations.fadeInQuick
      : nativeMotionAnimations.fadeInDownQuick,
    exiting: reducedMotion
      ? nativeMotionAnimations.fadeOutQuick
      : nativeMotionAnimations.fadeOutUpQuick,
  };
}

type BannerEntering = ReturnType<typeof getBannerMotion>['entering'];
type BannerExiting = ReturnType<typeof getBannerMotion>['exiting'];

function resolveDockState(
  sendsVoice: boolean,
  isRecording: boolean,
  voiceState: VoiceController['voiceState'],
  playback: PlaybackState,
): 'thinking' | 'speaking' | null {
  if (!sendsVoice || isRecording) {
    return null;
  }
  if (voiceState === 'transcribing' || voiceState === 'cleaning') {
    return 'thinking';
  }
  if (playback.auto && playback.playing) {
    return 'speaking';
  }
  return null;
}

function isStackedLayout(visibleSteering: boolean, wrap: WrapState, showAttachments: boolean) {
  return visibleSteering || wrap.hasWrapped || showAttachments;
}

function useComposerStyles() {
  return useStyles(() => ({
    composer: { width: '100%' },
    fieldsMain: { gap: 8 },
    stacked: { paddingHorizontal: 14, paddingTop: 6 },
    toolbar: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between' },
    toolbarBeside: { bottom: 0, left: 0, position: 'absolute', right: 0 },
    besideExpand: { paddingRight: 40 },
    expand: { height: 32, position: 'absolute', right: 4, top: 4, width: 32 },
    surface: { borderRadius: 24 },
    surfaceContent: { gap: 8, minHeight: 48, padding: 4 },
  }));
}

export function Composer(props: ComposerProps) {
  const providerKey =
    props.mode === 'chat' ? props.chatId : props.presentation === 'new-chat' ? 'new-chat' : 'inbox';
  return (
    <ComposerProvider key={providerKey}>
      <ComposerContent {...props} />
    </ComposerProvider>
  );
}

function ComposerErrorBanner({
  bannerEntering,
  bannerExiting,
  bannerLayout,
  voice,
}: {
  bannerEntering: BannerEntering;
  bannerExiting: BannerExiting;
  bannerLayout: typeof nativeMotionAnimations.layoutQuick | undefined;
  voice: VoiceController;
}) {
  if (voice.voiceState !== 'failed' || !voice.error) {
    return null;
  }
  return (
    <Animated.View entering={bannerEntering} exiting={bannerExiting}>
      <Animated.View layout={bannerLayout}>
        <InlineErrorBanner
          message={getVoiceComposerErrorPresentation(voice.error.code).message}
          onDismiss={voice.clearError}
        />
      </Animated.View>
    </Animated.View>
  );
}

function ComposerVoiceSlot({
  dockState,
  fields,
  isRecording,
  isTranscribing,
  sendsVoice,
  voice,
}: {
  dockState: 'thinking' | 'speaking' | null;
  fields: ReactNode;
  isRecording: boolean;
  isTranscribing: boolean;
  sendsVoice: boolean;
  voice: VoiceController;
}) {
  if (dockState && !isTranscribing) {
    return (
      <Animated.View
        entering={nativeMotionAnimations.fadeInQuick}
        exiting={nativeMotionAnimations.fadeOutQuick}
        key="voice-dock"
      >
        <VoiceDock
          state={dockState}
          onStop={() => {
            if (dockState === 'speaking') {
              stopAudioReply();
              return;
            }
            void voice.handleVoicePress();
          }}
          onCancel={() => {
            void voice.cancelVoiceRecording();
          }}
        />
      </Animated.View>
    );
  }
  if (isRecording || isTranscribing) {
    return (
      <Animated.View
        entering={nativeMotionAnimations.fadeInQuick}
        exiting={nativeMotionAnimations.fadeOutQuick}
        key="voice-panel"
      >
        <VoiceRecordingPanel
          capture={
            sendsVoice
              ? {
                  paused: voice.isPaused,
                  togglePause: voice.togglePause,
                }
              : undefined
          }
          isTranscribing={isTranscribing}
          liveTranscript={voice.liveTranscript}
          startedAt={voice.recordingStartedAt}
          onCancel={() => {
            void voice.cancelVoiceRecording();
          }}
          onDone={() => {
            void voice.handleVoicePress();
          }}
        />
      </Animated.View>
    );
  }
  return (
    <Animated.View
      entering={nativeMotionAnimations.fadeInQuick}
      exiting={nativeMotionAnimations.fadeOutQuick}
      key="composer-fields"
    >
      {fields}
    </Animated.View>
  );
}

function ComposerExpandControl({
  isExpanded,
  mutedForeground,
  onToggle,
  show,
  styles,
}: {
  isExpanded: boolean;
  mutedForeground: string;
  onToggle: () => void;
  show: boolean;
  styles: ReturnType<typeof useComposerStyles>;
}) {
  if (!show) {
    return null;
  }
  return (
    <IconButton
      accessibilityLabel={isExpanded ? 'Shrink message box' : 'Expand message box'}
      onPress={onToggle}
      style={styles.expand}
      testID="composer-expand"
      variant="plain"
    >
      <AppIcon
        name={
          isExpanded ? 'arrow.down.right.and.arrow.up.left' : 'arrow.up.left.and.arrow.down.right'
        }
        size={14}
        tintColor={mutedForeground}
      />
    </IconButton>
  );
}

function ComposerFields({
  bannerLayout,
  composerProps,
  controller,
  expandedHeight,
  handleActiveAreaSubmit,
  handlePlan,
  isStacked,
  messageStore,
  mutedForeground,
  steering,
  styles,
  submissionIsSubmitting,
  wrap,
}: {
  bannerLayout: typeof nativeMotionAnimations.layoutQuick | undefined;
  composerProps: ComposerProps;
  controller: ReturnType<typeof useComposerController>;
  expandedHeight: number | undefined;
  handleActiveAreaSubmit: (
    kind: ComposerSubmitKind,
    message: string,
    canSubmit: boolean,
    responseModality?: 'text' | 'audio',
  ) => void;
  handlePlan: (message: string) => void;
  isStacked: boolean;
  messageStore: ReturnType<typeof useComposerController>['messageStore'];
  mutedForeground: string;
  steering: ReturnType<typeof useReplySteering>;
  styles: ReturnType<typeof useComposerStyles>;
  submissionIsSubmitting: boolean;
  wrap: WrapState;
}) {
  const showExpand = wrap.isTall || wrap.isExpanded;
  const toolbarState = {
    isFocused: controller.isFocused,
    showAttachments: controller.showAttachments,
    isInteractionBusy: controller.isInteractionBusy,
  };
  const input = (
    <>
      {controller.showAttachments ? <ComposerAttachmentRow /> : undefined}
      <ComposerInput
        composerProps={composerProps}
        messageStore={messageStore}
        onFocus={controller.handleInputFocus}
        onBlur={controller.handleInputBlur}
        onChangeMessage={controller.setMessage}
        onContentHeight={wrap.handleContentHeight}
        expandedHeight={expandedHeight}
      />
    </>
  );
  const sendsVoice =
    composerProps.mode === 'chat' ||
    (composerProps.mode === 'inbox' && composerProps.entryMode === 'chat');
  const trailingActionsWidth = wrap.isEmpty ? (sendsVoice ? 92 : 46) : 92;
  const fieldPadding = isStacked
    ? [styles.stacked, showExpand && styles.besideExpand]
    : { paddingLeft: 46, paddingRight: trailingActionsWidth };

  return (
    <Animated.View layout={bannerLayout}>
      <View style={[styles.fieldsMain, fieldPadding]}>{input}</View>
      <View pointerEvents="box-none" style={[styles.toolbar, !isStacked && styles.toolbarBeside]}>
        {steering.visible ? (
          <ReplyActions state={steering} />
        ) : (
          <>
            <ComposerPlusButton
              composerProps={composerProps}
              messageStore={messageStore}
              uploadedAttachmentCount={controller.uploadedAttachmentIds.length}
              state={toolbarState}
              canPickMedia={controller.canPickMedia}
              voice={controller.voice}
              onChangeMessage={controller.setMessage}
              onPlan={
                composerProps.mode === 'inbox' && composerProps.onPlan ? handlePlan : undefined
              }
            />
            <ComposerTrailingAction
              composerProps={composerProps}
              messageStore={messageStore}
              uploadedAttachmentCount={controller.uploadedAttachmentIds.length}
              state={{ ...toolbarState, isSubmitting: submissionIsSubmitting }}
              canToggleVoice={controller.canToggleVoice}
              voice={controller.voice}
              onChangeMessage={controller.setMessage}
              onSubmit={handleActiveAreaSubmit}
            />
          </>
        )}
      </View>
      <ComposerExpandControl
        isExpanded={wrap.isExpanded}
        mutedForeground={mutedForeground}
        onToggle={wrap.toggleExpanded}
        show={showExpand}
        styles={styles}
      />
    </Animated.View>
  );
}

function ComposerContent(props: ComposerProps) {
  const submission = useComposerSubmission(props);
  const { accountId, container } = useOutbox();
  const sendsVoice = props.mode === 'chat' || props.entryMode === 'chat';
  const composerChatId = props.mode === 'chat' ? props.chatId : undefined;
  const onSent = props.onSent;
  const sendVoiceRef = useRef<(message: string) => void>(undefined);
  const controllerRef = useRef<ReturnType<typeof useComposerController> | null>(null);
  const handleVoiceTranscribed = useCallback((message: string) => {
    sendVoiceRef.current?.(message);
  }, []);
  const captureVoiceRecording = useCallback(
    async (fileUri: string, responseModality: 'text' | 'audio') => {
      const active = controllerRef.current;
      if (!active) {
        throw new Error('Composer is not ready for voice capture.');
      }
      const target = composerChatId
        ? { kind: 'chat' as const, chatId: composerChatId }
        : { kind: 'new-chat' as const };
      const generationId = randomUUID();
      const fileIds = active.uploadedAttachmentIds;
      await container.enqueue({
        accountId,
        kind: 'phone-voice-turn',
        idempotencyKey: generationId,
        orderingKey: composerChatId ? `chat:${composerChatId}` : 'new-chat',
        payload: {
          target,
          generationId,
          responseModality,
          endedAt: Date.now(),
          ...(fileIds.length > 0 ? { fileIds } : {}),
        },
        assets: [{ storage: 'outbox', sourceUri: fileUri, name: 'voice-recording.m4a' }],
      });
      active.markAttachmentsSubmitted(fileIds);
      try {
        new File(fileUri).delete();
      } catch {}
      active.clearComposer();
      onSent?.();
    },
    [accountId, composerChatId, container, onSent],
  );
  const controller = useComposerController({
    initialMessage: submission.initialMessage,
    isSubmitting: submission.isSubmitting,
    onDraftChange: submission.onDraftChange,
    onClearDraft: submission.onClearDraft,
    onVoiceTranscribed: sendsVoice ? handleVoiceTranscribed : undefined,
    ...(sendsVoice ? { captureVoiceRecording } : {}),
  });
  useEffect(() => {
    controllerRef.current = controller;
  }, [controller]);
  const presentation = getComposerSubmissionConfig(props);

  const onPlan = props.mode === 'inbox' ? props.onPlan : undefined;
  const handlePlan = useCallback(
    (message: string) => {
      if (!message.trim()) {
        return;
      }
      onPlan?.(message, controller.setMessage);
      controller.clearComposer();
    },
    [controller.clearComposer, controller.setMessage, onPlan],
  );

  const handleActiveAreaSubmit = useCallback(
    (
      kind: ComposerSubmitKind,
      message: string,
      canSubmit: boolean,
      responseModality?: 'text' | 'audio',
    ) => {
      if (canSubmit) {
        controller.markAttachmentsSubmitted(controller.uploadedAttachmentIds);
      }
      void submission.submit(
        {
          canSubmit,
          clearComposer: () => {
            controller.clearComposer();
            props.onSent?.();
          },
          fileIds: controller.uploadedAttachmentIds,
          images: controller.attachedImages,
          message,
          responseModality,
          restoreMessage: controller.setMessage,
        },
        kind,
      );
    },
    [
      controller.clearComposer,
      controller.markAttachmentsSubmitted,
      props.onSent,
      controller.setMessage,
      controller.uploadedAttachmentIds,
      controller.attachedImages,
      submission,
    ],
  );

  const { primarySubmitKind } = presentation;
  useEffect(() => {
    sendVoiceRef.current = (message: string) => {
      const canSubmit = message.trim().length > 0;
      markVoiceTiming('sent');
      handleActiveAreaSubmit(primarySubmitKind, message, canSubmit, 'audio');
    };
  }, [handleActiveAreaSubmit, primarySubmitKind]);

  const playback = useSyncExternalStore(subscribePlayback, getPlaybackSnapshot);
  const styles = useComposerStyles();
  const wrap = useComposerWrap(controller.messageStore);
  const steering = useReplySteering(
    props,
    controller.messageStore,
    controller.showAttachments,
    handleActiveAreaSubmit,
  );
  const isStacked = isStackedLayout(steering.visible, wrap, controller.showAttachments);
  const { mutedForeground } = useAppTheme().colors;
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardState((state) => state.height);
  const expandedHeight = wrap.isExpanded
    ? Math.max(windowHeight - keyboardHeight - 220, 216)
    : undefined;
  const prefersReducedMotion = useReducedMotion();
  const isRecording = controller.voice.isRecording;
  const isTranscribing = controller.voice.isTranscribing || controller.voice.isStopping;
  const dockState = resolveDockState(
    sendsVoice,
    isRecording,
    controller.voice.voiceState,
    playback,
  );
  const bannerMotion = getBannerMotion(prefersReducedMotion);

  return (
    <Animated.View
      style={styles.composer}
      layout={bannerMotion.layout}
      testID={presentation.shellTestID}
    >
      {steering.visible && props.mode === 'chat' ? (
        <ReplyStatus chatId={props.chatId} state={steering} />
      ) : null}
      <Surface
        collapsable={false}
        shadow={false}
        style={styles.surface}
        testID={`${presentation.shellTestID ?? 'composer'}-surface`}
      >
        <View style={styles.surfaceContent}>
          <ComposerErrorBanner
            bannerEntering={bannerMotion.entering}
            bannerExiting={bannerMotion.exiting}
            bannerLayout={bannerMotion.layout}
            voice={controller.voice}
          />
          <ComposerVoiceSlot
            dockState={dockState}
            fields=<ComposerFields
              bannerLayout={bannerMotion.layout}
              composerProps={props}
              controller={controller}
              expandedHeight={expandedHeight}
              handleActiveAreaSubmit={handleActiveAreaSubmit}
              handlePlan={handlePlan}
              isStacked={isStacked}
              messageStore={controller.messageStore}
              mutedForeground={mutedForeground}
              steering={steering}
              styles={styles}
              submissionIsSubmitting={submission.isSubmitting}
              wrap={wrap}
            />
            isRecording={isRecording}
            isTranscribing={isTranscribing}
            sendsVoice={sendsVoice}
            voice={controller.voice}
          />
        </View>
      </Surface>
    </Animated.View>
  );
}
