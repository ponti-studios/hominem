import { logger } from '@hominem/telemetry';
import { File } from 'expo-file-system';
import { useCallback, useRef, useState } from 'react';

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

export type VoiceResponseModality = 'text' | 'audio';

interface UseVoiceComposerInputOptions {
  getMessage: () => string;
  setMessage: (message: string) => void;
  onError?: (error: VoiceComposerError) => void;
  onTranscribed?: (message: string) => void;
  captureRecording?: (fileUri: string, responseModality: VoiceResponseModality) => Promise<void>;
}

export function useVoiceComposerInput({
  getMessage,
  setMessage,
  onError,
  onTranscribed,
  captureRecording,
}: UseVoiceComposerInputOptions) {
  const { cleanup, isCleaningVoice } = useVoiceCleanup();
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<VoiceComposerError | null>(null);
  const responseModalityRef = useRef<VoiceResponseModality>('audio');

  const processStoppedRecording = useCallback(
    async (fileUri: string) => {
      logger.info('[voice-transcriber] processStoppedRecording: start', { fileUri });
      markVoiceTiming('stop');
      setIsTranscribing(true);
      setTranscriptionError(null);

      if (captureRecording) {
        try {
          await captureRecording(fileUri, responseModalityRef.current);
        } catch (error) {
          logger.error('[voice-transcriber] capture failed', toError(error));
          try {
            new File(fileUri).delete();
          } catch {}
          const nextError = createVoiceComposerError('recording-failed');
          setTranscriptionError(nextError);
          onError?.(nextError);
        } finally {
          setIsTranscribing(false);
        }
        return;
      }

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
          const silent = createVoiceComposerError('no-speech');
          setTranscriptionError(silent);
          onError?.(silent);
          try {
            new File(fileUri).delete();
          } catch {}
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
    [captureRecording, cleanup, getMessage, setMessage, onError, onTranscribed],
  );

  const {
    error: recorderError,
    clearError: clearRecorderError,
    handleMicPress,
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

  const handleVoicePress = useCallback(
    async (responseModality?: VoiceResponseModality) => {
      if (responseModality) {
        responseModalityRef.current = responseModality;
      }
      await handleMicPress();
    },
    [handleMicPress],
  );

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
