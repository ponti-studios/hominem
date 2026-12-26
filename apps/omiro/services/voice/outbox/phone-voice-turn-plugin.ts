import { z } from 'zod';

import type { ChatTurnAdapter } from '~/services/chat/outbox/chat-turn-adapter';
import { chatTurnTargetSchema } from '~/services/chat/outbox/chat-turn-payload';
import type { OutboxOutcome, OutboxPlugin } from '~/services/outbox/core/types';

const phoneVoicePayloadSchema = z.object({
  target: chatTurnTargetSchema,
  generationId: z.string().min(1),
  transcript: z.string().optional(),
  fileIds: z.array(z.string()).optional(),
  responseModality: z.enum(['text', 'audio']).optional(),
  endedAt: z.number(),
});

export type PhoneVoiceTurnPayload = z.infer<typeof phoneVoicePayloadSchema>;

export interface PhoneVoiceTurnPluginOptions {
  chatTurns: ChatTurnAdapter;
  transcribe: (uri: string) => Promise<{ rawText: string }>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const status = Reflect.get(error, 'status');
  return typeof status === 'number' ? status : null;
}

function errorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const code = Reflect.get(error, 'code');
  return typeof code === 'string' ? code : null;
}

function chatFailure(error: unknown): OutboxOutcome {
  const message = errorMessage(error);
  const status = errorStatus(error);
  if (status === 408 || status === 429 || (status !== null && status >= 500)) {
    return { status: 'retry', error: message };
  }
  if (status !== null && status >= 400 && status < 500) {
    return { status: 'needs_attention', error: message };
  }
  if (status !== null) {
    return { status: 'retry', error: message };
  }
  return { status: 'needs_reconcile', error: message };
}

export function createPhoneVoiceTurnPlugin(
  options: PhoneVoiceTurnPluginOptions,
): OutboxPlugin<PhoneVoiceTurnPayload> {
  return {
    kind: 'phone-voice-turn',
    payloadVersion: 1,
    validate: (raw) => phoneVoicePayloadSchema.parse(raw),
    async execute(ctx, operation) {
      let transcript = operation.payload.transcript?.trim();
      if (!transcript) {
        const audio = operation.assets.find((asset) => asset.storage === 'outbox');
        if (!audio) {
          return { status: 'needs_attention', error: 'Voice recording is missing.' };
        }
        try {
          const uri = await ctx.resolveAsset(audio);
          const result = await options.transcribe(uri);
          transcript = result.rawText.trim();
        } catch (error) {
          if (errorCode(error) === 'MISSING_PERMISSION') {
            return {
              status: 'needs_attention',
              error: 'Microphone and speech recognition permission is required.',
            };
          }
          return { status: 'retry', error: `Transcription failed: ${errorMessage(error)}` };
        }
        if (!transcript) {
          return {
            status: 'needs_attention',
            error: 'Omiro didn’t catch any words in that recording.',
          };
        }
        await ctx.checkpoint({ transcript });
      }

      const responseModality = operation.payload.responseModality ?? 'audio';
      try {
        const acceptance = await options.chatTurns.submit(
          {
            target: operation.payload.target,
            generationId: operation.payload.generationId,
            message: transcript,
            ...(operation.payload.fileIds ? { fileIds: operation.payload.fileIds } : {}),
            responseModality,
          },
          ctx.signal,
        );
        return { status: 'delivered', result: acceptance };
      } catch (error) {
        return chatFailure(error);
      }
    },
    async reconcile(ctx, operation) {
      const transcript = operation.payload.transcript?.trim();
      if (!transcript) {
        return { status: 'retry', error: 'Transcription did not finish.' };
      }
      const responseModality = operation.payload.responseModality ?? 'audio';
      try {
        const result = await options.chatTurns.reconcile({
          target: operation.payload.target,
          generationId: operation.payload.generationId,
          message: transcript,
          ...(operation.payload.fileIds ? { fileIds: operation.payload.fileIds } : {}),
          responseModality,
        });
        if (result.status === 'accepted') {
          return { status: 'delivered', result: result.acceptance };
        }
        if (result.status === 'not_accepted') {
          return { status: 'retry', error: 'The turn was not accepted yet.' };
        }
        return { status: 'needs_reconcile', error: 'Waiting to confirm delivery.' };
      } catch (error) {
        return chatFailure(error);
      }
    },
  };
}
