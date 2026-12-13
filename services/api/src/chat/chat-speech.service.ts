import { randomUUID } from 'node:crypto';

import {
  AUDIO_TTS_MODEL,
  getSpeechUsageEstimate,
  synthesizeSpeech,
  synthesizeSpeechStream,
} from '@hominem/ai';
import { ChatSpeechRunRepository } from '@hominem/db/chats';
import { ChatRepository } from '@hominem/db/chats';
import type { ChatMessageFileRecord, ChatSpeechHeardInput } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { fileStorageService } from '@hominem/storage';
import { getTelemetryTracer, logger } from '@hominem/telemetry';
import { SpanStatusCode } from '@opentelemetry/api';

import {
  assertAIUsageAllowed,
  recordAIUsageEvent,
  startAIUsageTimer,
} from '../application/ai-usage.service';
import type { SpokenAudio } from './speech-stream';
import { holdSpokenAudio, takeEarlyReport } from './spoken-audio-ledger';
import { startSpokenAudioSweeper } from './spoken-audio-sweeper';

export class ChatSpeechUnavailableError extends Error {
  constructor() {
    super('Speech playback is unavailable.');
    this.name = 'ChatSpeechUnavailableError';
  }
}

export class ChatSpeechMessageNotFoundError extends Error {
  constructor() {
    super('Assistant message');
    this.name = 'ChatSpeechMessageNotFoundError';
  }
}

export type ChatSpeechStream = {
  stream: ReadableStream<Uint8Array>;
  mimeType: string;
  providerReadyDurationMs: number;
};

const tracer = getTelemetryTracer('hominem.chat');
const MAX_CHARS = 2_000;

export type SynthesizedChatAudio = {
  file: ChatMessageFileRecord | null;
  eventId: string;
  speechRunId: string;
  generationId: string | null;
  usageAvailable: boolean;
  status: 'succeeded' | 'failed';
  // Whether the audio was heard, for a reply that was spoken live. Absent for speech that is not
  // tracked this way.
  heard?: ChatSpeechHeardInput;
};

export async function streamMessageSpeech(input: {
  chatId: string;
  messageId: string;
  ownerUserId: string;
}): Promise<ChatSpeechStream> {
  await assertAIUsageAllowed(input.ownerUserId);
  await ChatRepository.getOwnedOrThrow(db, input.chatId, input.ownerUserId);
  const message = await ChatRepository.getMessageById(db, input.chatId, input.messageId);
  if (!message || message.role !== 'assistant') {
    throw new ChatSpeechMessageNotFoundError();
  }

  const eventId = randomUUID();
  const speechRunId = randomUUID();
  const startedAt = performance.now();
  let firstAudioByteAt: number | null = null;
  let audioBytes = 0;
  const span = tracer.startSpan('chat.speech', {
    attributes: {
      'speech.feature': 'chat_speech',
      'speech.character_count': message.content.length,
    },
  });
  const duration = startAIUsageTimer();
  await ChatSpeechRunRepository.create(db, {
    id: speechRunId,
    messageId: input.messageId,
    ownerUserId: input.ownerUserId,
    usageEventId: eventId,
    provider: 'openrouter',
    characterCount: message.content.length,
  });
  const usagePromise = getSpeechUsageEstimate({
    model: AUDIO_TTS_MODEL,
    characterCount: message.content.length,
  }).catch((error: unknown) => {
    logger.warn('chat_speech_pricing_unavailable', {
      speechRunId,
      error: error instanceof Error ? error.message : 'Speech pricing unavailable',
    });
    return null;
  });
  const text = message.content.trim().slice(0, MAX_CHARS);
  if (!text) {
    span.setStatus({ code: SpanStatusCode.ERROR });
    span.end();
    await recordAIUsageEvent({
      eventId,
      userId: input.ownerUserId,
      feature: 'chat_speech',
      operation: 'speech',
      model: AUDIO_TTS_MODEL,
      usage: null,
      status: 'failed',
      error: 'No text to synthesize',
      durationMs: duration(),
      metadata: { messageId: input.messageId, characterCount: 0 },
    });
    await ChatSpeechRunRepository.markComplete(db, { id: speechRunId, status: 'failed' });
    await ChatSpeechRunRepository.markReconciliation(db, {
      id: speechRunId,
      status: 'failed',
      error: 'No text to synthesize',
    });
    throw new ChatSpeechUnavailableError();
  }

  let result;
  try {
    result = await synthesizeSpeechStream({ text });
  } catch (error) {
    span.recordException(new Error('Speech provider failed'));
    span.setStatus({ code: SpanStatusCode.ERROR });
    span.end();
    await recordAIUsageEvent({
      eventId,
      userId: input.ownerUserId,
      feature: 'chat_speech',
      operation: 'speech',
      model: AUDIO_TTS_MODEL,
      usage: null,
      status: 'failed',
      error: error instanceof Error ? error.message : 'Speech provider failed',
      durationMs: duration(),
      metadata: { messageId: input.messageId, characterCount: text.length },
    });
    await ChatSpeechRunRepository.markComplete(db, { id: speechRunId, status: 'failed' });
    await ChatSpeechRunRepository.markReconciliation(db, {
      id: speechRunId,
      status: 'failed',
      error: 'Speech provider failed',
    });
    throw new ChatSpeechUnavailableError();
  }
  const providerReadyDurationMs = Math.max(0, Math.round(performance.now() - startedAt));
  span.setAttribute('speech.provider_wait_ms', providerReadyDurationMs);
  logger.info('chat_speech_provider_ready', { speechRunId, providerReadyDurationMs });
  if (result.generationId) {
    await ChatSpeechRunRepository.setProviderGenerationId(db, {
      id: speechRunId,
      providerGenerationId: result.generationId,
    });
  }

  const reader = result.stream.getReader();
  let finished = false;
  const finish = async (status: 'succeeded' | 'failed', error?: unknown) => {
    if (finished) return;
    finished = true;
    const usage = status === 'succeeded' ? await usagePromise : null;
    await recordAIUsageEvent({
      eventId,
      userId: input.ownerUserId,
      feature: 'chat_speech',
      operation: 'speech',
      model: AUDIO_TTS_MODEL,
      usage,
      status,
      ...(error ? { error } : {}),
      durationMs: duration(),
      metadata: {
        messageId: input.messageId,
        characterCount: message.content.length,
        ...(usage
          ? {
              costSource: usage.costSource ?? null,
              costPerCharacterUsd: usage.costPerCharacterUsd ?? null,
            }
          : {}),
      },
    });
    await ChatSpeechRunRepository.markComplete(db, { id: speechRunId, status });
    await ChatSpeechRunRepository.markReconciliation(db, {
      id: speechRunId,
      status: usage ? 'succeeded' : 'failed',
      ...(usage ? {} : { error: 'Speech pricing was unavailable' }),
    });
  };

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await reader.read();
        if (next.done) {
          span.setAttributes({
            'speech.time_to_first_audio_byte_ms':
              firstAudioByteAt === null
                ? -1
                : Math.max(0, Math.round(firstAudioByteAt - startedAt)),
            'speech.audio_bytes': audioBytes,
          });
          span.setStatus({ code: SpanStatusCode.OK });
          span.end();
          await finish('succeeded');
          controller.close();
          return;
        }
        if (firstAudioByteAt === null) firstAudioByteAt = performance.now();
        audioBytes += next.value.byteLength;
        controller.enqueue(next.value);
      } catch (error) {
        logger.error('chat_speech_failed', {
          operation: 'chat.speech.stream',
          failureType: 'chat.speech.stream_failed',
          audioBytes,
          error_name: error instanceof Error ? error.name : 'unknown',
        });
        span.recordException(new Error('Speech stream failed'));
        span.setStatus({ code: SpanStatusCode.ERROR });
        span.end();
        await finish('failed', error);
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      await finish('failed', reason);
    },
  });

  return { stream, mimeType: result.mimeType, providerReadyDurationMs };
}

// `prepared` is audio that was already made while the reply was streaming (see StreamedReplySpeech);
// without it, the whole reply is synthesized here in one request. Pass `null` when streaming
// speech was tried and failed, to record the failure without trying again.
export async function synthesizeReplyAudioFile(
  userId: string,
  assistantText: string,
  prepared?: { buffer: Buffer; mimeType: string; generationId: string | null } | null,
  options: { store?: boolean; heard?: ChatSpeechHeardInput } = {},
): Promise<SynthesizedChatAudio> {
  const store = options.store ?? true;
  const eventId = randomUUID();
  const speechRunId = randomUUID();
  const duration = startAIUsageTimer();
  const span = tracer.startSpan('chat.speech', {
    attributes: {
      'speech.feature': 'chat_speech',
      'speech.character_count': assistantText.length,
    },
  });
  const usagePromise = getSpeechUsageEstimate({
    model: AUDIO_TTS_MODEL,
    characterCount: assistantText.length,
  }).catch((error: unknown) => {
    logger.warn('chat_speech_pricing_unavailable', {
      error: error instanceof Error ? error.message : 'Speech pricing unavailable',
    });
    return null;
  });

  try {
    const text = assistantText.trim().slice(0, MAX_CHARS);
    if (!text) throw new Error('No text to synthesize');
    if (prepared === null) throw new Error('Streaming speech failed');
    const result = prepared ?? (await synthesizeSpeech({ text }));
    // Audio nobody has heard is not stored: the caller keeps it back until it knows.
    const stored = store
      ? await fileStorageService.storeFile(result.buffer, result.mimeType, userId, {
          originalName: 'reply.mp3',
        })
      : null;
    const usage = await usagePromise;
    await recordAIUsageEvent({
      eventId,
      userId,
      feature: 'chat_speech',
      operation: 'speech',
      model: AUDIO_TTS_MODEL,
      usage,
      status: 'succeeded',
      durationMs: duration(),
      metadata: {
        costSource: usage?.costSource ?? null,
        costPerCharacterUsd: usage?.costPerCharacterUsd ?? null,
        characterCount: text.length,
      },
    });
    span.setAttribute('speech.audio_bytes', result.buffer.byteLength);
    span.end();
    return {
      file: stored
        ? {
            type: 'audio',
            fileId: stored.id,
            url: stored.url,
            filename: stored.originalName,
            mimeType: result.mimeType,
            size: result.buffer.byteLength,
          }
        : null,
      eventId,
      speechRunId,
      generationId: result.generationId ?? null,
      usageAvailable: usage !== null,
      status: 'succeeded',
      ...(options.heard ? { heard: options.heard } : {}),
    };
  } catch (error) {
    span.recordException(error instanceof Error ? error : new Error('Speech synthesis failed'));
    span.end();
    await recordAIUsageEvent({
      eventId,
      userId,
      feature: 'chat_speech',
      operation: 'speech',
      model: AUDIO_TTS_MODEL,
      usage: null,
      status: 'failed',
      error: error instanceof Error ? error.message : 'Speech synthesis failed',
      durationMs: duration(),
      metadata: {},
    });
    return {
      file: null,
      eventId,
      speechRunId,
      generationId: null,
      usageAvailable: false,
      status: 'failed',
    };
  }
}

// A reply spoken live, while it was being written. It is paid for either way, so its cost is
// recorded now, but the audio is only stored once the phone says it was heard to the end. If that
// report already came (someone stopped it before the reply finished), the answer is known here.
export async function recordLiveReplyAudio(input: {
  userId: string;
  chatId: string;
  generationId: string;
  assistantText: string;
  spoken: SpokenAudio;
}): Promise<SynthesizedChatAudio> {
  const report = takeEarlyReport(input.generationId, input.userId);
  const characterCount = input.assistantText.trim().slice(0, MAX_CHARS).length;
  if (report) {
    const heardToEnd = report.heardToEnd;
    return synthesizeReplyAudioFile(input.userId, input.assistantText, input.spoken, {
      store: heardToEnd,
      heard: {
        heardStatus: heardToEnd ? 'heard' : report.heardClips > 0 ? 'partial' : 'unheard',
        generatedClipCount: report.generatedClips,
        heardClipCount: report.heardClips,
        unheardReason: heardToEnd ? null : report.reason,
        audioStored: heardToEnd,
      },
    });
  }
  const audio = await synthesizeReplyAudioFile(input.userId, input.assistantText, input.spoken, {
    store: false,
    heard: { heardStatus: 'pending', generatedClipCount: input.spoken.clipCount },
  });
  if (audio.status === 'succeeded') {
    const lost = holdSpokenAudio(input.generationId, {
      userId: input.userId,
      chatId: input.chatId,
      characterCount,
      audio: input.spoken,
    });
    startSpokenAudioSweeper(lost);
  }
  return audio;
}

export async function persistSpeechRun(
  messageId: string,
  ownerUserId: string,
  characterCount: number,
  audio: SynthesizedChatAudio,
  speechRunId: string,
): Promise<void> {
  await ChatSpeechRunRepository.createIfAbsent(db, {
    id: speechRunId,
    messageId,
    ownerUserId,
    usageEventId: audio.eventId,
    provider: 'openrouter',
    characterCount,
    ...(audio.heard ? { heard: audio.heard } : {}),
  });
  if (audio.generationId) {
    await ChatSpeechRunRepository.setProviderGenerationId(db, {
      id: speechRunId,
      providerGenerationId: audio.generationId,
    });
  }
  await ChatSpeechRunRepository.markComplete(db, { id: speechRunId, status: audio.status });
  await ChatSpeechRunRepository.markInitialReconciliation(db, {
    id: speechRunId,
    status: audio.usageAvailable ? 'succeeded' : 'failed',
    ...(audio.usageAvailable ? {} : { error: 'Speech pricing was unavailable' }),
  });
}
