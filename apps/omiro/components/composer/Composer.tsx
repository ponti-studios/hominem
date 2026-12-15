import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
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
import { markVoiceTiming } from '~/services/voice-timing';

import type { ComposerProps, ComposerSubmitKind } from './composer.types';
import { ComposerAttachmentRow } from './ComposerAttachmentRow';
import { ComposerProvider } from './ComposerContext';
import { ComposerInput } from './ComposerInput';
import { ComposerPlusButton } from './ComposerPlusButton';
import { getComposerSubmissionConfig } from './composerSubmission.helpers';
import { ComposerTrailingAction } from './ComposerTrailingAction';
import { ReplyStatus, ReplyActions } from './ReplyControls';
import { useComposerController } from './useComposerController';
import { useComposerSubmission } from './useComposerSubmission';
import { useComposerWrap } from './useComposerWrap';
import { useReplySteering } from './useReplySteering';
import { getVoiceComposerErrorPresentation } from './voiceComposerInput.helpers';

export type { ComposerProps } from './composer.types';

export function Composer(props: ComposerProps) {
  return (
    <ComposerProvider
      key={
        props.mode === 'chat'
          ? props.chatId
          : props.presentation === 'new-chat'
            ? 'new-chat'
            : 'inbox'
      }
    >
      <ComposerContent {...props} />
    </ComposerProvider>
  );
}

function ComposerContent(props: ComposerProps) {
  const submission = useComposerSubmission(props);
  // Voice mode: in a chat (or a new one) the words you say are sent as they are heard,
  // so the transcript lands in the conversation. Notes keep it as a draft to edit.
  const sendsVoice = props.mode === 'chat' || props.entryMode === 'chat';
  const sendVoiceRef = useRef<(message: string) => void>(undefined);
  const handleVoiceTranscribed = useCallback((message: string) => {
    sendVoiceRef.current?.(message);
  }, []);
  const controller = useComposerController({
    initialMessage: submission.initialMessage,
    isSubmitting: submission.isSubmitting,
    onDraftChange: submission.onDraftChange,
    onClearDraft: submission.onClearDraft,
    onVoiceTranscribed: sendsVoice ? handleVoiceTranscribed : undefined,
  });
  const presentation = getComposerSubmissionConfig(props);

  const onPlan = props.mode === 'inbox' ? props.onPlan : undefined;
  // Planning hands the words over and empties the composer; if the request
  // fails or is cancelled the planner puts them back.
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
      // A spoken question gets a spoken answer.
      handleActiveAreaSubmit(primarySubmitKind, message, canSubmit, 'audio');
    };
  }, [handleActiveAreaSubmit, primarySubmitKind]);

  const playback = useSyncExternalStore(subscribePlayback, getPlaybackSnapshot);

  const styles = useStyles(() => ({
    composer: { width: '100%' },
    // While the text fits on one line the buttons sit beside it. Once it wraps, the
    // text takes the whole width and they move to a row underneath. The input stays
    // put in the tree either way, so it keeps focus through the switch.
    fieldsMain: { gap: 8 },
    stacked: { paddingHorizontal: 14, paddingTop: 6 },
    toolbar: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between' },
    toolbarBeside: { bottom: 0, left: 0, position: 'absolute', right: 0 },
    // Room for the expand button.
    besideExpand: { paddingRight: 40 },
    expand: { height: 32, position: 'absolute', right: 4, top: 4, width: 32 },
    // A fixed corner, not a pill: at one line (48 tall) it still reads as round, and
    // it stays a rounded box as the text grows instead of becoming an oval that cuts it off.
    surface: { borderRadius: 24 },
    surfaceContent: { gap: 8, minHeight: 48, padding: 4 },
  }));
  const wrap = useComposerWrap(controller.messageStore);
  const steering = useReplySteering(
    props,
    controller.messageStore,
    controller.showAttachments,
    handleActiveAreaSubmit,
  );
  const isStacked = steering.visible || wrap.hasWrapped || controller.showAttachments;
  const showExpand = wrap.isTall || wrap.isExpanded;
  const { mutedForeground } = useAppTheme().colors;
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardState((state) => state.height);
  // Expanded fills what the keyboard leaves, short of the header.
  const expandedHeight = wrap.isExpanded
    ? Math.max(windowHeight - keyboardHeight - 220, 216)
    : undefined;
  const prefersReducedMotion = useReducedMotion();

  const isRecording = controller.voice.isRecording;
  const isTranscribing = controller.voice.isTranscribing || controller.voice.isStopping;
  const voiceState = controller.voice.voiceState;
  const dockState =
    !sendsVoice || isRecording
      ? null
      : voiceState === 'transcribing' || voiceState === 'cleaning'
        ? ('thinking' as const)
        : playback.auto && playback.playing
          ? ('speaking' as const)
          : null;

  const errorBanner =
    controller.voice.voiceState === 'failed' && controller.voice.error ? (
      <InlineErrorBanner
        message={getVoiceComposerErrorPresentation(controller.voice.error.code).message}
        onDismiss={controller.voice.clearError}
      />
    ) : undefined;

  const bannerLayout = prefersReducedMotion ? undefined : nativeMotionAnimations.layoutQuick;
  const bannerEntering = prefersReducedMotion
    ? nativeMotionAnimations.fadeInQuick
    : nativeMotionAnimations.fadeInDownQuick;
  const bannerExiting = prefersReducedMotion
    ? nativeMotionAnimations.fadeOutQuick
    : nativeMotionAnimations.fadeOutUpQuick;

  const input = (
    <>
      {controller.showAttachments ? <ComposerAttachmentRow /> : undefined}
      <ComposerInput
        composerProps={props}
        messageStore={controller.messageStore}
        onFocus={controller.handleInputFocus}
        onBlur={controller.handleInputBlur}
        onChangeMessage={controller.setMessage}
        onContentHeight={wrap.handleContentHeight}
        expandedHeight={expandedHeight}
      />
    </>
  );
  const trailingAction = (
    <ComposerTrailingAction
      composerProps={props}
      messageStore={controller.messageStore}
      uploadedAttachmentCount={controller.uploadedAttachmentIds.length}
      state={{
        isFocused: controller.isFocused,
        showAttachments: controller.showAttachments,
        isInteractionBusy: controller.isInteractionBusy,
        isSubmitting: submission.isSubmitting,
      }}
      canToggleVoice={controller.canToggleVoice}
      voice={controller.voice}
      onChangeMessage={controller.setMessage}
      onSubmit={handleActiveAreaSubmit}
    />
  );

  const plusButton = (
    <ComposerPlusButton
      composerProps={props}
      messageStore={controller.messageStore}
      uploadedAttachmentCount={controller.uploadedAttachmentIds.length}
      state={{
        isFocused: controller.isFocused,
        showAttachments: controller.showAttachments,
        isInteractionBusy: controller.isInteractionBusy,
      }}
      canPickMedia={controller.canPickMedia}
      voice={controller.voice}
      onChangeMessage={controller.setMessage}
      onPlan={props.mode === 'inbox' && props.onPlan ? handlePlan : undefined}
    />
  );

  return (
    <Animated.View style={styles.composer} layout={bannerLayout} testID={presentation.shellTestID}>
      {steering.visible && props.mode === 'chat' ? (
        <ReplyStatus chatId={props.chatId} state={steering} />
      ) : null}
      {/* Its margin comes from ComposerDock. */}
      <Surface
        collapsable={false}
        shadow={false}
        style={styles.surface}
        testID={`${presentation.shellTestID ?? 'composer'}-surface`}
      >
        <View style={styles.surfaceContent}>
          {errorBanner ? (
            // Split: entering/exiting on the outer view, layout on the inner
            // one -- same reasoning as chat-message.tsx and the two Animated.Views
            // just below. Both on one node fight over opacity.
            <Animated.View entering={bannerEntering} exiting={bannerExiting}>
              <Animated.View layout={bannerLayout}>{errorBanner}</Animated.View>
            </Animated.View>
          ) : undefined}

          {dockState && !isTranscribing ? (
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
                  void controller.voice.handleVoicePress();
                }}
                onCancel={() => {
                  void controller.voice.cancelVoiceRecording();
                }}
              />
            </Animated.View>
          ) : isRecording || isTranscribing ? (
            <Animated.View
              entering={nativeMotionAnimations.fadeInQuick}
              exiting={nativeMotionAnimations.fadeOutQuick}
              key="voice-panel"
            >
              <VoiceRecordingPanel
                capture={
                  sendsVoice
                    ? {
                        paused: controller.voice.isPaused,
                        togglePause: controller.voice.togglePause,
                      }
                    : undefined
                }
                isTranscribing={isTranscribing}
                liveTranscript={controller.voice.liveTranscript}
                startedAt={controller.voice.recordingStartedAt}
                onCancel={() => {
                  void controller.voice.cancelVoiceRecording();
                }}
                onDone={() => {
                  void controller.voice.handleVoicePress();
                }}
              />
            </Animated.View>
          ) : (
            <Animated.View
              entering={nativeMotionAnimations.fadeInQuick}
              exiting={nativeMotionAnimations.fadeOutQuick}
              key="composer-fields"
            >
              <Animated.View layout={bannerLayout}>
                <View
                  style={[
                    styles.fieldsMain,
                    isStacked
                      ? [styles.stacked, showExpand && styles.besideExpand]
                      : // Clear of the + on the left, and the mic (and send) on the right.
                        { paddingLeft: 46, paddingRight: wrap.isEmpty ? 46 : 92 },
                  ]}
                >
                  {input}
                </View>
                <View
                  pointerEvents="box-none"
                  style={[styles.toolbar, !isStacked && styles.toolbarBeside]}
                >
                  {steering.visible ? (
                    <ReplyActions state={steering} />
                  ) : (
                    <>
                      {plusButton}
                      {trailingAction}
                    </>
                  )}
                </View>
                {showExpand ? (
                  <IconButton
                    accessibilityLabel={
                      wrap.isExpanded ? 'Shrink message box' : 'Expand message box'
                    }
                    onPress={wrap.toggleExpanded}
                    style={styles.expand}
                    testID="composer-expand"
                    variant="plain"
                  >
                    <AppIcon
                      name={
                        wrap.isExpanded
                          ? 'arrow.down.right.and.arrow.up.left'
                          : 'arrow.up.left.and.arrow.down.right'
                      }
                      size={14}
                      tintColor={mutedForeground}
                    />
                  </IconButton>
                ) : null}
              </Animated.View>
            </Animated.View>
          )}
        </View>
      </Surface>
    </Animated.View>
  );
}
