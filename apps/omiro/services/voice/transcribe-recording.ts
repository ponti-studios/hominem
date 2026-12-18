import { logger } from '@hominem/telemetry';

import VoiceTranscriberModule, { VoiceTranscriberErrorCode } from '~/modules/voice-transcriber';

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
