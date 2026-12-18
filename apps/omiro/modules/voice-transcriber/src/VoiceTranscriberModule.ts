import { requireNativeModule } from 'expo';

// Keep in sync with VoiceTranscriberException codes in VoiceTranscriberModule.swift.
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
  warmSpeechModel(): Promise<void>;
  downloadSpeechModel(): Promise<void>;
  deleteSpeechModel(): Promise<void>;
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
