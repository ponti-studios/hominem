import { randomUUID } from 'node:crypto';

import { AUDIO_STT_MODEL, OpenRouterRequestError } from '@hominem/ai';
import { Hono } from 'hono';

import {
  assertAIUsageAllowed,
  recordAIUsageEvent,
  startAIUsageTimer,
} from '../../application/ai-usage.service';
import {
  cleanupVoiceInput,
  shouldBypassVoiceCleanup,
} from '../../application/voice-cleanup.service';
import { transcribeVoiceInput } from '../../application/voice-transcription.service';
import { VoiceCleanupInputSchema, VoiceTranscribeInputSchema } from '../../schemas/voice.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { zValidator } from '../validator';

const authenticatedVoiceRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .use('/transcribe', rateLimitMiddleware({ bucket: 'voice-transcribe', windowSec: 60, max: 20 }))
  .post('/transcribe', zValidator('json', VoiceTranscribeInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');

    await assertAIUsageAllowed(userId);

    const eventId = randomUUID();
    const getDurationMs = startAIUsageTimer();
    try {
      const result = await transcribeVoiceInput(input);
      await recordAIUsageEvent({
        eventId,
        userId,
        feature: 'voice_transcribe',
        operation: 'speech',
        usage: result.usage,
        model: result.model,
        status: 'succeeded',
        durationMs: getDurationMs(),
        metadata: {
          format: input.format,
          language: input.language ?? null,
        },
      });
      return c.json({ text: result.text });
    } catch (error) {
      await recordAIUsageEvent({
        eventId,
        userId,
        feature: 'voice_transcribe',
        operation: 'speech',
        model: AUDIO_STT_MODEL,
        status: 'failed',
        error,
        durationMs: getDurationMs(),
        metadata: {
          format: input.format,
          language: input.language ?? null,
        },
      });
      const status =
        error instanceof OpenRouterRequestError && (error.status === 401 || error.status === 429)
          ? error.status
          : 500;
      return c.json(
        {
          error:
            status === 401
              ? 'Voice transcription authentication failed'
              : status === 429
                ? 'Voice transcription rate limit exceeded'
                : 'Voice transcription failed',
          failureType: 'ai.voice_transcribe.failed',
        },
        status,
      );
    }
  })
  .use('/cleanup', rateLimitMiddleware({ bucket: 'voice-cleanup', windowSec: 60, max: 30 }))
  .post('/cleanup', zValidator('json', VoiceCleanupInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');
    const bypassed = shouldBypassVoiceCleanup(input.rawText);

    if (!bypassed) {
      await assertAIUsageAllowed(userId);
    }

    const eventId = randomUUID();
    const getDurationMs = startAIUsageTimer();

    const result = await cleanupVoiceInput(input);
    if (result.kind === 'provider-error') {
      await recordAIUsageEvent({
        eventId,
        userId,
        feature: 'voice_cleanup',
        operation: 'structured_output',
        status: 'failed',
        error: result.error,
        durationMs: getDurationMs(),
        metadata: {
          source: input.source,
          locale: input.locale ?? null,
        },
      });
      return c.json({ message: result.message }, result.status);
    }

    if (!bypassed) {
      await recordAIUsageEvent({
        eventId,
        userId,
        feature: 'voice_cleanup',
        operation: 'structured_output',
        usage: result.usage,
        status: 'succeeded',
        durationMs: getDurationMs(),
        metadata: {
          source: input.source,
          locale: input.locale ?? null,
        },
      });
    }

    return c.json(result.output);
  });

export const voiceRoutes = authenticatedVoiceRoutes;
