import { logger } from '@hominem/telemetry';

import VoiceTranscriberModule, { VoiceTranscriberErrorCode } from '~/modules/voice-transcriber';

// The iOS Simulator has no speech recognizer, so a spoken turn can never be transcribed there
// and the voice flow can't be tried end to end. In a development build only, setting
// EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT (in .env.development.local) makes that one failure return the
// set text instead, as if it had been heard. It never applies on a device, where recognition
// works, nor to any other failure, nor outside development.
function codeOf(error: unknown) {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined;
}

export async function transcribeRecording(fileUri: string) {
  try {
    return await VoiceTranscriberModule.transcribeFile(fileUri);
  } catch (error) {
    const standIn = (process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT ?? '').trim();
    if (__DEV__ && standIn && codeOf(error) === VoiceTranscriberErrorCode.RECOGNIZER_UNAVAILABLE) {
      logger.warn('[voice-transcriber] no speech recognizer here; using the dev stand-in text');
      return {
        rawText: standIn,
        locale: 'en-US',
        engine: 'speech-analyzer' as const,
        isOnDevice: true as const,
      };
    }
    throw error;
  }
}
