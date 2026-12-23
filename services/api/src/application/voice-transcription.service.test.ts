import { ValidationError } from '@hominem/db/errors';
import { describe, expect, it, vi } from 'vitest';

import { transcribeVoiceInput } from './voice-transcription.service';

describe('voice transcription service', () => {
  it('decodes base64 audio and forwards format and language', async () => {
    const transcribe = vi.fn().mockResolvedValue({
      text: 'Hello there.',
      model: 'model',
      usage: null,
    });

    const result = await transcribeVoiceInput(
      { audio: Buffer.from('audio').toString('base64'), format: 'webm', language: 'en' },
      { transcribeAudio: transcribe },
    );

    expect(result).toEqual({ text: 'Hello there.', model: 'model', usage: null });
    expect(transcribe).toHaveBeenCalledWith({
      audio: Buffer.from('audio'),
      format: 'webm',
      language: 'en',
    });
  });

  it('rejects empty audio', async () => {
    const transcribe = vi.fn();

    await expect(
      transcribeVoiceInput({ audio: '', format: 'wav' }, { transcribeAudio: transcribe }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(transcribe).not.toHaveBeenCalled();
  });
});
