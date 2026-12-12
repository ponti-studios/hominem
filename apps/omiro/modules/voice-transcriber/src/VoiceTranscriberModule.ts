import { requireNativeModule } from 'expo';

// Must stay in sync with the `code` values thrown by VoiceTranscriberException
// in VoiceTranscriberModule.swift -- that's the only other place these
// strings are defined, so a typo on either side would silently break routing.
export const VoiceTranscriberErrorCode = {
  INVALID_AUDIO_URL: 'INVALID_AUDIO_URL',
  RECOGNIZER_UNAVAILABLE: 'RECOGNIZER_UNAVAILABLE',
  MISSING_PERMISSION: 'MISSING_PERMISSION',
  EMPTY_TRANSCRIPT: 'EMPTY_TRANSCRIPT',
} as const;

type SpeechRecognitionPermissionStatus = 'authorized' | 'denied' | 'notDetermined' | 'restricted';

interface VoiceTranscriptionResult {
  rawText: string;
  locale: string;
  engine: 'speech-analyzer' | 'parakeet';
  isOnDevice: true;
}

type SpeechModelStatus = 'notDownloaded' | 'downloading' | 'ready';

type VoiceTranscriberModuleType = {
  getSpeechModelStatus(): Promise<SpeechModelStatus>;
  /** Loads the speech model ahead of a recording. Does nothing when it isn't downloaded. */
  warmSpeechModel(): Promise<void>;
  downloadSpeechModel(): Promise<void>;
  deleteSpeechModel(): Promise<void>;
  /** Emits `onPartialTranscript` while recording. Does nothing without the speech model. */
  startLiveTranscription(): Promise<void>;
  stopLiveTranscription(): Promise<void>;
  addListener(
    event: 'onPartialTranscript',
    listener: (payload: { text: string }) => void,
  ): { remove(): void };
  getPermissions(): Promise<SpeechRecognitionPermissionStatus>;
  requestPermissions(): Promise<SpeechRecognitionPermissionStatus>;
  transcribeFile(audioUri: string): Promise<VoiceTranscriptionResult>;
};

export default requireNativeModule<VoiceTranscriberModuleType>('VoiceTranscriber');
