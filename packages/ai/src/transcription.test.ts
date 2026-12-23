import { describe, expect, it, vi } from 'vitest';

const { createClient, createTranscription } = vi.hoisted(() => ({
  createClient: vi.fn(),
  createTranscription: vi.fn(),
}));

vi.mock('./shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./shared')>();
  return {
    ...actual,
    createOpenRouterClient: createClient,
  };
});

import { transcribeAudio } from './transcription';

describe('transcribeAudio', () => {
  it('sends base64 audio to the configured STT model and maps usage', async () => {
    createTranscription.mockResolvedValue({
      text: '  hello from voice  ',
      usage: { cost: 0.001, inputTokens: 12, outputTokens: 4, totalTokens: 16, seconds: 1.5 },
    });
    createClient.mockReturnValue({ stt: { createTranscription } });

    const result = await transcribeAudio({
      audio: new TextEncoder().encode('audio bytes'),
      format: 'webm',
      language: 'en',
      temperature: 0.2,
    });

    expect(createTranscription).toHaveBeenCalledWith(
      {
        sttRequest: {
          inputAudio: {
            data: Buffer.from('audio bytes').toString('base64'),
            format: 'webm',
          },
          model: expect.any(String),
          language: 'en',
          temperature: 0.2,
        },
      },
      { timeoutMs: 30_000 },
    );
    expect(result).toEqual({
      text: 'hello from voice',
      model: expect.any(String),
      usage: {
        provider: 'openrouter',
        model: result.model,
        promptTokens: 12,
        outputTokens: 4,
        totalTokens: 16,
        reportedTotalTokens: null,
        costUsd: 0.001,
        cachedPromptTokens: null,
        reasoningTokens: null,
      },
    });
  });

  it('omits optional fields and returns null usage when the provider omits it', async () => {
    createTranscription.mockResolvedValue({ text: 'plain words' });
    createClient.mockReturnValue({ stt: { createTranscription } });

    const result = await transcribeAudio({
      audio: new Uint8Array([1, 2, 3]),
      format: 'wav',
      model: 'custom/stt-model',
    });

    expect(createTranscription).toHaveBeenCalledWith(
      {
        sttRequest: {
          inputAudio: { data: 'AQID', format: 'wav' },
          model: 'custom/stt-model',
        },
      },
      { timeoutMs: 30_000 },
    );
    expect(result).toEqual({ text: 'plain words', model: 'custom/stt-model', usage: null });
  });

  it('surfaces a provider mismatch when reported totals differ', async () => {
    createTranscription.mockResolvedValue({
      text: 'words',
      usage: { inputTokens: 3, outputTokens: 2, totalTokens: 7 },
    });
    createClient.mockReturnValue({ stt: { createTranscription } });

    const result = await transcribeAudio({ audio: new Uint8Array([1]), format: 'mp3' });

    expect(result.usage).toMatchObject({
      promptTokens: 3,
      outputTokens: 2,
      totalTokens: 7,
      reportedTotalTokens: 7,
      costUsd: null,
    });
  });

  it('normalizes provider failures', async () => {
    createTranscription.mockRejectedValue(
      Object.assign(new Error('rate limited'), { status: 429 }),
    );
    createClient.mockReturnValue({ stt: { createTranscription } });

    await expect(
      transcribeAudio({ audio: new Uint8Array([1]), format: 'mp3' }),
    ).rejects.toMatchObject({
      name: 'OpenRouterRequestError',
      status: 429,
    });
  });
});
