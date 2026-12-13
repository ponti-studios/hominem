import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const transcribeFile = vi.fn();

vi.mock('~/modules/voice-transcriber', () => ({
  default: { transcribeFile },
  VoiceTranscriberErrorCode: {
    RECOGNIZER_UNAVAILABLE: 'RECOGNIZER_UNAVAILABLE',
    MISSING_PERMISSION: 'MISSING_PERMISSION',
  },
}));
vi.mock('@hominem/telemetry', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { transcribeRecording } = await import('~/services/voice/transcribe-recording');

function setDev(value: boolean) {
  Object.defineProperty(globalThis, '__DEV__', { configurable: true, value });
}

describe('transcribeRecording', () => {
  beforeEach(() => {
    transcribeFile.mockReset();
    delete process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT;
  });

  afterEach(() => {
    setDev(false);
    delete process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT;
  });

  it('returns what the recognizer heard', async () => {
    const heard = {
      rawText: 'hello there',
      locale: 'en-GB',
      engine: 'speech-analyzer',
      isOnDevice: true,
    };
    transcribeFile.mockResolvedValue(heard);

    await expect(transcribeRecording('file:///a.m4a')).resolves.toBe(heard);
  });

  it('uses the dev stand-in only when there is no recognizer, in development', async () => {
    setDev(true);
    process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT = '  How do I learn guitar?  ';
    transcribeFile.mockRejectedValue({ code: 'RECOGNIZER_UNAVAILABLE' });

    await expect(transcribeRecording('file:///a.m4a')).resolves.toMatchObject({
      rawText: 'How do I learn guitar?',
    });
  });

  it('does not use the stand-in outside development', async () => {
    process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT = 'How do I learn guitar?';
    const failure = { code: 'RECOGNIZER_UNAVAILABLE' };
    transcribeFile.mockRejectedValue(failure);

    await expect(transcribeRecording('file:///a.m4a')).rejects.toBe(failure);
  });

  it('does not hide any other failure, even in development', async () => {
    setDev(true);
    process.env.EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT = 'How do I learn guitar?';
    const failure = { code: 'MISSING_PERMISSION' };
    transcribeFile.mockRejectedValue(failure);

    await expect(transcribeRecording('file:///a.m4a')).rejects.toBe(failure);
  });

  it('rethrows when no stand-in is set', async () => {
    setDev(true);
    const failure = { code: 'RECOGNIZER_UNAVAILABLE' };
    transcribeFile.mockRejectedValue(failure);

    await expect(transcribeRecording('file:///a.m4a')).rejects.toBe(failure);
  });
});
