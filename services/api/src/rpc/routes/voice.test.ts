import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRpcUser } from '../../testkit/fixtures/time-block';
import { createRpcTestApp, postJson } from '../../testkit/rpc-test-app';

const mocks = vi.hoisted(() => ({
  assertAIUsageAllowed: vi.fn(),
  recordAIUsageEvent: vi.fn(),
  startAIUsageTimer: vi.fn(() => () => 42),
  redisIncr: vi.fn().mockResolvedValue(1),
  redisExpire: vi.fn().mockResolvedValue(1),
}));

vi.mock('../../application/ai-usage.service', () => ({
  assertAIUsageAllowed: mocks.assertAIUsageAllowed,
  recordAIUsageEvent: mocks.recordAIUsageEvent,
  startAIUsageTimer: mocks.startAIUsageTimer,
}));

vi.mock('@hominem/services/redis', () => ({
  redis: {
    incr: mocks.redisIncr,
    expire: mocks.redisExpire,
  },
}));

import { voiceRoutes } from './voice';

const testUser = makeRpcUser();

function createApp(authenticated = true) {
  return createRpcTestApp(voiceRoutes, {
    authenticated,
    path: '/api/voice',
    user: testUser,
  });
}

function audioMarker(text: string) {
  return Buffer.from(text, 'utf8').toString('base64');
}

describe('voice transcribe route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startAIUsageTimer.mockReturnValue(() => 42);
    mocks.redisIncr.mockResolvedValue(1);
    mocks.redisExpire.mockResolvedValue(1);
  });

  it('requires authentication', async () => {
    const response = await postJson(createApp(false), '/api/voice/transcribe', {
      audio: audioMarker('hello'),
      format: 'wav',
    });

    expect(response.status).toBe(401);
  });

  it.each([
    { audio: audioMarker('hello'), format: 'bmp' },
    { audio: 'not base64!', format: 'wav' },
    { audio: audioMarker('hello'), format: 'wav', language: 'English' },
  ])('rejects invalid input: %j', async (body) => {
    const response = await postJson(createApp(), '/api/voice/transcribe', body);

    expect(response.status).toBe(400);
    expect(mocks.recordAIUsageEvent).not.toHaveBeenCalled();
  });

  it('transcribes audio and records usage', async () => {
    const response = await postJson(createApp(), '/api/voice/transcribe', {
      audio: audioMarker('SCRIPT:TRANSCRIPT=hello from the browser'),
      format: 'webm',
      language: 'en',
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ text: 'hello from the browser' });
    expect(mocks.assertAIUsageAllowed).toHaveBeenCalledWith(testUser.id);
    expect(mocks.recordAIUsageEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: expect.any(String),
        userId: testUser.id,
        feature: 'voice_transcribe',
        operation: 'speech',
        model: 'mistralai/voxtral-mini-transcribe',
        status: 'succeeded',
        durationMs: 42,
        metadata: { format: 'webm', language: 'en' },
        usage: {
          provider: 'openrouter',
          model: 'mistralai/voxtral-mini-transcribe',
          promptTokens: 12,
          outputTokens: 4,
          totalTokens: 16,
          reportedTotalTokens: null,
          costUsd: 0.001,
          cachedPromptTokens: null,
          reasoningTokens: null,
        },
      }),
    );
  });

  it('returns 429 and records failed usage when the provider is rate limited', async () => {
    const response = await postJson(createApp(), '/api/voice/transcribe', {
      audio: audioMarker('SCRIPT:STT_FAIL'),
      format: 'webm',
    });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: 'Voice transcription rate limit exceeded',
      failureType: 'ai.voice_transcribe.failed',
    });
    expect(mocks.recordAIUsageEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: testUser.id,
        feature: 'voice_transcribe',
        operation: 'speech',
        status: 'failed',
        error: expect.any(Error),
        durationMs: 42,
        metadata: { format: 'webm', language: null },
      }),
    );
  });
});
