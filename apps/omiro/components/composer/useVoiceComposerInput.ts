import { logger } from '@hominem/telemetry';
import { File } from 'expo-file-system';
import { useCallback, useState } from 'react';

import { useLiveTranscript } from '~/components/composer/useLiveTranscript';
import {
  createVoiceComposerError,
  deriveVoiceComposerState,
  maybeApplyCleanedTranscript,
  mergeTranscriptIntoDraft,
  type VoiceComposerError,
} from '~/components/composer/voiceComposerInput.helpers';
import { getNativeErrorCode, useVoiceRecorder } from '~/hooks/useVoiceRecorder';
import { VoiceTranscriberErrorCode } from '~/modules/voice-transcriber';
import { useVoiceCleanup } from '~/services/ai';
import { toError } from '~/services/to-error';
import { markVoiceTiming } from '~/services/voice-timing';
import { transcribeRecording } from '~/services/voice/transcribe-recording';

interface UseVoiceComposerInputOptions {
  getMessage: () => string;
  setMessage: (message: string) => void;
  onError?: (error: VoiceComposerError) => void;
  // Hands the transcript over to be sent as it is, instead of leaving it in the draft to edit.
  // The cleanup pass is skipped: the words are already on their way.
  onTranscribed?: (message: string) => void;
}

// Drives the voice pipeline end to end: useVoiceRecorder owns record/stop and
// its own permission/start errors. Once a recording stops, this hook takes
// over for transcription (on-device, synchronous with the UI) and cleanup
// (a background LLM pass that swaps in cleaner text if it finishes before
// the user's touched the draft again).
export function useVoiceComposerInput({
  getMessage,
  setMessage,
  onError,
  onTranscribed,
}: UseVoiceComposerInputOptions) {
  const { cleanup, isCleaningVoice } = useVoiceCleanup();
  const [isTranscribing, setIsTranscribing] = useState(false);
  // Transcription/cleanup failures are separate from recording lifecycle
  // failures (permission/start), which useVoiceRecorder owns below. Keeping
  // them in their own state means processStoppedRecording doesn't need to
  // reach into anything returned by that later hook call.
  const [transcriptionError, setTranscriptionError] = useState<VoiceComposerError | null>(null);

  const processStoppedRecording = useCallback(
    async (fileUri: string) => {
      logger.info('[voice-transcriber] processStoppedRecording: start', { fileUri });
      markVoiceTiming('stop');
      setIsTranscribing(true);
      setTranscriptionError(null);

      try {
        try {
          const recorded = new File(fileUri);
          logger.info('[voice-transcriber] recorded file', {
            exists: recorded.exists,
            size: recorded.exists ? recorded.size : null,
          });
        } catch (statError) {
          logger.warn('[voice-transcriber] could not stat recorded file', {
            error: statError instanceof Error ? statError.message : 'Unknown error',
          });
        }
        logger.info('[voice-transcriber] processStoppedRecording: calling transcribeFile');
        const result = await transcribeRecording(fileUri);
        logger.info('[voice-transcriber] processStoppedRecording: transcribeFile resolved', {
          rawTextLength: result.rawText.length,
          locale: result.locale,
          isOnDevice: result.isOnDevice,
        });
        markVoiceTiming('transcribed');
        const rawText = result.rawText.trim();
        if (!rawText) {
          logger.warn('[voice-transcriber] processStoppedRecording: empty rawText, aborting');
          // Say so: a recording that quietly turns into nothing looks like a broken button.
          const silent = createVoiceComposerError('no-speech');
          setTranscriptionError(silent);
          onError?.(silent);
          try {
            new File(fileUri).delete();
          } catch {
            // The temporary file is already gone or unreadable; nothing left to clean up.
          }
          return;
        }

        const insertedDraft = mergeTranscriptIntoDraft(getMessage(), rawText);
        setMessage(insertedDraft);
        setIsTranscribing(false);
        if (onTranscribed) {
          onTranscribed(insertedDraft);
          return;
        }
        logger.info('[voice-transcriber] processStoppedRecording: draft updated, starting cleanup');
        void cleanup({
          rawText,
          locale: result.locale,
          source: 'apple-on-device',
        })
          .then((cleanupResult) => {
            logger.info('[voice-cleanup] cleanup resolved', {
              changed: cleanupResult.changed,
            });
            setMessage(
              maybeApplyCleanedTranscript({
                currentDraft: getMessage(),
                insertedDraft,
                rawText,
                cleanedText: cleanupResult.cleanedText,
                changed: cleanupResult.changed,
              }),
            );
          })
          .catch((error: unknown) => {
            logger.warn('[voice-cleanup] background cleanup failed', {
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          });
      } catch (error) {
        logger.error(
          '[voice-transcriber] processStoppedRecording: transcription failed',
          toError(error),
        );
        try {
          new File(fileUri).delete();
        } catch (deleteError) {
          logger.error(
            '[voice-transcriber] processStoppedRecording: orphaned file delete failed',
            toError(deleteError),
          );
        }
        // Permission can get revoked mid-session (user backgrounds the app,
        // turns off Speech Recognition in Settings, comes back, stops a long
        // recording) -- route that to the same permission-denied UX instead
        // of a generic transcription failure.
        const code = getNativeErrorCode(error);
        logger.info('[voice-transcriber] processStoppedRecording: native error code', { code });
        const nextError = createVoiceComposerError(
          code === VoiceTranscriberErrorCode.MISSING_PERMISSION
            ? 'permission-denied'
            : 'transcription-failed',
        );
        setTranscriptionError(nextError);
        onError?.(nextError);
      } finally {
        setIsTranscribing(false);
        logger.info('[voice-transcriber] processStoppedRecording: finished');
      }
    },
    [cleanup, getMessage, setMessage, onError, onTranscribed],
  );

  const {
    error: recorderError,
    clearError: clearRecorderError,
    handleMicPress: handleVoicePress,
    cancelVoiceRecording: cancelVoiceRecordingInternal,
    isRecording,
    isStopping,
    isPaused,
    togglePause,
    isRecordingElsewhere,
    recordingStartedAt,
  } = useVoiceRecorder<VoiceComposerError>({
    onRecordingStopped: processStoppedRecording,
    createPermissionDeniedError: () => createVoiceComposerError('permission-denied'),
    createRecordingFailedError: () => createVoiceComposerError('recording-failed'),
    onError,
  });

  // recorderError (permission/start failures) wins since it means
  // transcription never even got a chance to run.
  const error = recorderError ?? transcriptionError;

  const clearError = useCallback(() => {
    clearRecorderError();
    setTranscriptionError(null);
  }, [clearRecorderError]);

  const cancelVoiceRecording = useCallback(
    async (reason?: Parameters<typeof cancelVoiceRecordingInternal>[0]) => {
      await cancelVoiceRecordingInternal(reason);
      setTranscriptionError(null);
    },
    [cancelVoiceRecordingInternal],
  );

  const liveTranscript = useLiveTranscript(recordingStartedAt, isPaused || isStopping);

  const voiceState = deriveVoiceComposerState({
    isRecording,
    isTranscribing,
    isCleaningVoice,
    error,
  });

  const isBusy = voiceState !== 'idle' && voiceState !== 'failed';

  return {
    handleVoicePress,
    cancelVoiceRecording,
    isBusy,
    isRecording,
    isStopping,
    isPaused,
    togglePause,
    isRecordingElsewhere,
    isCleaningVoice,
    isTranscribing,
    liveTranscript,
    voiceState,
    error,
    clearError,
    recordingStartedAt,
  };
}
