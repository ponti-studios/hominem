import { describe, expect, it, vi } from 'vitest';

import type {
  ChatTurnAdapter,
  ChatTurnReconcileResult,
} from '~/services/chat/outbox/chat-turn-adapter';
import type {
  OutboxAssetRef,
  OutboxAttemptContext,
  OutboxOutcome,
  OutboxRecord,
} from '~/services/outbox/core/types';
import {
  createPhoneVoiceTurnPlugin,
  type PhoneVoiceTurnPayload,
} from '~/services/voice/outbox/phone-voice-turn-plugin';
import {
  createWatchChatTurnPlugin,
  type WatchChatTurnPayload,
} from '~/services/watch/outbox/watch-chat-turn-plugin';

function chatAdapter(overrides: Partial<ChatTurnAdapter> = {}) {
  const submit = vi.fn(async () => ({
    chatId: 'chat-1',
    generationId: 'gen-1',
  }));
  const reconcile = vi.fn(async (): Promise<ChatTurnReconcileResult> => ({
    status: 'accepted',
    acceptance: { chatId: 'chat-1', generationId: 'gen-1' },
  }));
  const adapter: ChatTurnAdapter = { submit, reconcile, ...overrides };
  return { adapter, submit, reconcile };
}

function attemptContext() {
  const checkpoint = vi.fn(async () => undefined);
  const resolveAsset = vi.fn(async (asset: OutboxAssetRef) =>
    asset.storage === 'external' ? asset.ref : 'file:///outbox/voice.m4a',
  );
  const controller = new AbortController();
  const ctx: OutboxAttemptContext = {
    signal: controller.signal,
    now: 1_000,
    checkpoint,
    resolveAsset,
  };
  return { ctx, checkpoint, resolveAsset, controller };
}

function phoneOperation(
  overrides: Partial<OutboxRecord<PhoneVoiceTurnPayload>> = {},
): OutboxRecord<PhoneVoiceTurnPayload> {
  return {
    id: 'op-1',
    accountId: 'account-1',
    kind: 'phone-voice-turn',
    idempotencyKey: 'gen-1',
    orderingKey: 'chat:chat-1',
    payloadVersion: 1,
    payload: {
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: 'gen-1',
      endedAt: 1_000,
    },
    state: 'in_flight',
    attempts: 1,
    nextAttemptAt: 1_000,
    leaseOwner: 'runtime-1',
    leaseExpiresAt: 2_000,
    lastError: null,
    result: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    deliveredAt: null,
    assets: [
      {
        id: 'asset-1',
        operationId: 'op-1',
        storage: 'outbox',
        ref: 'account-1/op-1/voice.m4a',
        name: 'voice.m4a',
        createdAt: 1_000,
      },
    ],
    ...overrides,
  };
}

function watchOperation(
  overrides: Partial<OutboxRecord<WatchChatTurnPayload>> = {},
): OutboxRecord<WatchChatTurnPayload> {
  return {
    id: 'op-watch',
    accountId: 'account-1',
    kind: 'watch-chat-turn',
    idempotencyKey: 'gen-1',
    orderingKey: 'chat:chat-1',
    payloadVersion: 1,
    payload: {
      turnId: 'turn-1',
      taskIdentifier: 'task-1',
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: 'gen-1',
    },
    state: 'in_flight',
    attempts: 1,
    nextAttemptAt: 1_000,
    leaseOwner: 'runtime-1',
    leaseExpiresAt: 2_000,
    lastError: null,
    result: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    deliveredAt: null,
    assets: [
      {
        id: 'asset-2',
        operationId: 'op-watch',
        storage: 'external',
        ref: 'file:///pending/turn-1.m4a',
        name: 'watch-turn-1.m4a',
        createdAt: 1_000,
      },
    ],
    ...overrides,
  };
}

describe('phone voice turn plugin', () => {
  it('transcribes a staged recording, checkpoints the transcript, and submits an audio turn', async () => {
    const { adapter, submit } = chatAdapter();
    const transcribe = vi.fn(async () => ({ rawText: '  hello there  ' }));
    const plugin = createPhoneVoiceTurnPlugin({ chatTurns: adapter, transcribe });
    const { ctx, checkpoint, resolveAsset } = attemptContext();

    const outcome = await plugin.execute(ctx, phoneOperation());

    expect(resolveAsset).toHaveBeenCalledWith(expect.objectContaining({ id: 'asset-1' }));
    expect(transcribe).toHaveBeenCalledWith('file:///outbox/voice.m4a');
    expect(checkpoint).toHaveBeenCalledWith({ transcript: 'hello there' });
    expect(submit).toHaveBeenCalledWith(
      {
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-1',
        message: 'hello there',
        responseModality: 'audio',
      },
      ctx.signal,
    );
    expect(outcome).toEqual({
      status: 'delivered',
      result: { chatId: 'chat-1', generationId: 'gen-1' },
    });
  });

  it('submits a mic turn as a text reply when the payload asks for text', async () => {
    const { adapter, submit } = chatAdapter();
    const transcribe = vi.fn(async () => ({ rawText: 'hello there' }));
    const plugin = createPhoneVoiceTurnPlugin({ chatTurns: adapter, transcribe });
    const { ctx } = attemptContext();

    await plugin.execute(
      ctx,
      phoneOperation({
        payload: {
          target: { kind: 'chat', chatId: 'chat-1' },
          generationId: 'gen-1',
          responseModality: 'text',
          endedAt: 1_000,
        },
      }),
    );

    expect(transcribe).toHaveBeenCalledWith('file:///outbox/voice.m4a');
    expect(submit).toHaveBeenCalledWith(
      {
        target: { kind: 'chat', chatId: 'chat-1' },
        generationId: 'gen-1',
        message: 'hello there',
        responseModality: 'text',
      },
      ctx.signal,
    );
  });

  it('reconciles a mic text turn with the text modality', async () => {
    const { adapter, reconcile } = chatAdapter();
    const plugin = createPhoneVoiceTurnPlugin({
      chatTurns: adapter,
      transcribe: vi.fn(async () => ({ rawText: 'unused' })),
    });
    const { ctx } = attemptContext();

    await plugin.reconcile?.(
      ctx,
      phoneOperation({
        payload: {
          target: { kind: 'chat', chatId: 'chat-1' },
          generationId: 'gen-1',
          transcript: 'hello there',
          responseModality: 'text',
          endedAt: 1_000,
        },
      }),
    );

    expect(reconcile).toHaveBeenCalledWith({
      target: { kind: 'chat', chatId: 'chat-1' },
      generationId: 'gen-1',
      message: 'hello there',
      responseModality: 'text',
    });
  });

  it('skips transcription when a durable transcript checkpoint already exists', async () => {
    const { adapter, submit } = chatAdapter();
    const transcribe = vi.fn(async () => ({ rawText: 'late' }));
    const plugin = createPhoneVoiceTurnPlugin({ chatTurns: adapter, transcribe });
    const { ctx, checkpoint, resolveAsset } = attemptContext();

    await plugin.execute(
      ctx,
      phoneOperation({
        payload: {
          target: { kind: 'new-chat' },
          generationId: 'gen-1',
          transcript: 'already transcribed',
          endedAt: 1_000,
        },
      }),
    );

    expect(transcribe).not.toHaveBeenCalled();
    expect(resolveAsset).not.toHaveBeenCalled();
    expect(checkpoint).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { kind: 'new-chat' },
        message: 'already transcribed',
        responseModality: 'audio',
      }),
      ctx.signal,
    );
  });

  it('requires attention when the recording has no words or lacks permission', async () => {
    const { adapter } = chatAdapter();
    const empty = createPhoneVoiceTurnPlugin({
      chatTurns: adapter,
      transcribe: async () => ({ rawText: '   ' }),
    });
    const { ctx } = attemptContext();
    expect(await empty.execute(ctx, phoneOperation())).toEqual({
      status: 'needs_attention',
      error: 'Omiro didn’t catch any words in that recording.',
    });

    const denied = createPhoneVoiceTurnPlugin({
      chatTurns: adapter,
      transcribe: async () => {
        throw Object.assign(new Error('no mic'), { code: 'MISSING_PERMISSION' });
      },
    });
    expect(await denied.execute(ctx, phoneOperation())).toEqual({
      status: 'needs_attention',
      error: 'Microphone and speech recognition permission is required.',
    });
  });

  it('retries transient transcription and chat failures but reconciles network ambiguity', async () => {
    const transient = createPhoneVoiceTurnPlugin({
      chatTurns: chatAdapter().adapter,
      transcribe: async () => {
        throw new Error('engine busy');
      },
    });
    const { ctx } = attemptContext();
    expect(await transient.execute(ctx, phoneOperation())).toEqual({
      status: 'retry',
      error: 'Transcription failed: engine busy',
    });

    const transcript = {
      target: { kind: 'chat' as const, chatId: 'chat-1' },
      generationId: 'gen-1',
      transcript: 'ready',
      endedAt: 1_000,
    };
    const serverError = createPhoneVoiceTurnPlugin({
      chatTurns: chatAdapter({
        submit: vi.fn(async () => {
          throw Object.assign(new Error('unavailable'), { status: 503 });
        }),
      }).adapter,
      transcribe: vi.fn(async () => ({ rawText: 'unused' })),
    });
    expect(await serverError.execute(ctx, phoneOperation({ payload: transcript }))).toEqual({
      status: 'retry',
      error: 'unavailable',
    });

    const rejected = createPhoneVoiceTurnPlugin({
      chatTurns: chatAdapter({
        submit: vi.fn(async () => {
          throw Object.assign(new Error('invalid'), { status: 422 });
        }),
      }).adapter,
      transcribe: vi.fn(async () => ({ rawText: 'unused' })),
    });
    expect(await rejected.execute(ctx, phoneOperation({ payload: transcript }))).toEqual({
      status: 'needs_attention',
      error: 'invalid',
    });

    const network = createPhoneVoiceTurnPlugin({
      chatTurns: chatAdapter({
        submit: vi.fn(async () => {
          throw new Error('connection dropped');
        }),
      }).adapter,
      transcribe: vi.fn(async () => ({ rawText: 'unused' })),
    });
    expect(await network.execute(ctx, phoneOperation({ payload: transcript }))).toEqual({
      status: 'needs_reconcile',
      error: 'connection dropped',
    });
  });

  it('reconciles an already submitted turn without retranscribing', async () => {
    const { adapter, reconcile } = chatAdapter();
    const transcribe = vi.fn(async () => ({ rawText: 'unused' }));
    const plugin = createPhoneVoiceTurnPlugin({ chatTurns: adapter, transcribe });
    const { ctx } = attemptContext();
    const operation = phoneOperation({
      payload: {
        target: { kind: 'chat' as const, chatId: 'chat-1' },
        generationId: 'gen-1',
        transcript: 'hello there',
        endedAt: 1_000,
      },
    });

    expect(await plugin.reconcile?.(ctx, operation)).toEqual({
      status: 'delivered',
      result: { chatId: 'chat-1', generationId: 'gen-1' },
    });
    expect(transcribe).not.toHaveBeenCalled();

    reconcile.mockResolvedValueOnce({ status: 'not_accepted' });
    expect(await plugin.reconcile?.(ctx, operation)).toEqual({
      status: 'retry',
      error: 'The turn was not accepted yet.',
    });

    reconcile.mockResolvedValueOnce({ status: 'unknown' });
    expect(await plugin.reconcile?.(ctx, operation)).toEqual({
      status: 'needs_reconcile',
      error: 'Waiting to confirm delivery.',
    });

    const noTranscript = createPhoneVoiceTurnPlugin({ chatTurns: adapter, transcribe });
    const pending = await noTranscript.reconcile?.(ctx, phoneOperation());
    expect(pending).toEqual({ status: 'retry', error: 'Transcription did not finish.' });
  });
});

describe('watch chat turn plugin', () => {
  it('uses the external clip, transcribes once, submits, and acks the Watch on delivery', async () => {
    const { adapter, submit } = chatAdapter();
    const transcribe = vi.fn(async () => ({ rawText: 'watch words' }));
    const bridge = {
      completeRecording: vi.fn(),
      discardRecording: vi.fn(),
      endProcessing: vi.fn(),
    };
    const plugin = createWatchChatTurnPlugin({ chatTurns: adapter, transcribe, bridge });
    const { ctx, checkpoint, resolveAsset } = attemptContext();

    const outcome = await plugin.execute(ctx, watchOperation());

    expect(resolveAsset).toHaveBeenCalledWith(expect.objectContaining({ id: 'asset-2' }));
    expect(transcribe).toHaveBeenCalledWith('file:///pending/turn-1.m4a');
    expect(checkpoint).toHaveBeenCalledWith({ transcript: 'watch words' });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'watch words', responseModality: 'audio' }),
      ctx.signal,
    );
    expect(outcome).toEqual({
      status: 'delivered',
      result: { chatId: 'chat-1', generationId: 'gen-1' },
    });

    await plugin.onDelivered?.(watchOperation(), outcome);
    expect(bridge.completeRecording).toHaveBeenCalledWith('turn-1');
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-1');
  });

  it('requires attention for empty speech and releases the clip only on discard', async () => {
    const adapter = chatAdapter().adapter;
    const bridge = {
      completeRecording: vi.fn(),
      discardRecording: vi.fn(),
      endProcessing: vi.fn(),
    };
    const plugin = createWatchChatTurnPlugin({
      chatTurns: adapter,
      transcribe: async () => ({ rawText: ' ' }),
      bridge,
    });
    const { ctx } = attemptContext();
    const outcome: OutboxOutcome = await plugin.execute(ctx, watchOperation());

    expect(outcome).toEqual({
      status: 'needs_attention',
      error: 'Omiro didn’t catch any words in that recording.',
    });
    await plugin.onDiscard?.(watchOperation());
    expect(bridge.discardRecording).toHaveBeenCalledWith('turn-1');
    expect(bridge.endProcessing).toHaveBeenCalledWith('task-1');
    expect(bridge.completeRecording).not.toHaveBeenCalled();
  });
});
