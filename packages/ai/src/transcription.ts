import type { STTUsage } from '@openrouter/sdk/models';

import {
  AUDIO_STT_MODEL,
  createOpenRouterClient,
  normalizeOpenRouterError,
  type AIUsageMetrics,
  type OpenRouterClientOptions,
} from './shared';

const STT_REQUEST_TIMEOUT_MS = 30_000;

export type TranscribeAudioFormat = 'mp3' | 'wav' | 'flac' | 'm4a' | 'ogg' | 'webm' | 'aac';

export type TranscribeAudioInput = OpenRouterClientOptions & {
  audio: Uint8Array;
  format: TranscribeAudioFormat;
  model?: string;
  language?: string;
  temperature?: number;
};

export type TranscribeAudioResult = {
  text: string;
  model: string;
  usage: AIUsageMetrics | null;
};

function normalizeSttUsage(model: string, usage: STTUsage | undefined): AIUsageMetrics | null {
  if (!usage) return null;

  const promptTokens = usage.inputTokens ?? 0;
  const outputTokens = usage.outputTokens ?? 0;
  const computedTotal = promptTokens + outputTokens;
  const reportedTotal = usage.totalTokens ?? null;
  const totalTokens = reportedTotal ?? computedTotal;

  return {
    provider: 'openrouter',
    model,
    promptTokens,
    outputTokens,
    totalTokens,
    reportedTotalTokens:
      reportedTotal === null || reportedTotal === computedTotal ? null : reportedTotal,
    costUsd: usage.cost ?? null,
    cachedPromptTokens: null,
    reasoningTokens: null,
  };
}

export async function transcribeAudio(input: TranscribeAudioInput): Promise<TranscribeAudioResult> {
  const model = input.model ?? AUDIO_STT_MODEL;
  const client = createOpenRouterClient(input);

  try {
    const response = await client.stt.createTranscription(
      {
        sttRequest: {
          inputAudio: {
            data: Buffer.from(input.audio).toString('base64'),
            format: input.format,
          },
          model,
          ...(input.language ? { language: input.language } : {}),
          ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
        },
      },
      { timeoutMs: STT_REQUEST_TIMEOUT_MS },
    );

    return {
      text: response.text.trim(),
      model,
      usage: normalizeSttUsage(model, response.usage),
    };
  } catch (error) {
    throw normalizeOpenRouterError(error);
  }
}
