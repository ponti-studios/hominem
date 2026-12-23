import { transcribeAudio, type AIUsageMetrics } from '@hominem/ai';
import { ValidationError } from '@hominem/db/errors';

import type { VoiceTranscribeInput } from '../schemas/voice.schema';

export type VoiceTranscriptionResult = {
  text: string;
  model: string;
  usage: AIUsageMetrics | null;
};

type VoiceTranscriptionDependencies = {
  transcribeAudio: typeof transcribeAudio;
};

export async function transcribeVoiceInput(
  input: VoiceTranscribeInput,
  deps: VoiceTranscriptionDependencies = { transcribeAudio },
): Promise<VoiceTranscriptionResult> {
  const audio = Buffer.from(input.audio, 'base64');
  if (audio.length === 0) {
    throw new ValidationError('Audio is empty');
  }

  return deps.transcribeAudio({
    audio,
    format: input.format,
    ...(input.language ? { language: input.language } : {}),
  });
}
