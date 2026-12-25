import { z } from 'zod';

import type { ChatTurnAdapter } from '~/services/chat/outbox/chat-turn-adapter';
import { chatTurnTargetSchema } from '~/services/chat/outbox/chat-turn-payload';
import type { OutboxOutcome, OutboxPlugin } from '~/services/outbox/core/types';

const watchChatTurnPayloadSchema = z.object({
  turnId: z.string().min(1),
  taskIdentifier: z.string().optional(),
  target: chatTurnTargetSchema,
  generationId: z.string().min(1),
  transcript: z.string().optional(),
});

export type WatchChatTurnPayload = z.infer<typeof watchChatTurnPayloadSchema>;

interface WatchTurnBridge {
  completeRecording(turnId: string): void;
  discardRecording(turnId: string): void;
  endProcessing(taskIdentifier: string): void;
}

export interface WatchChatTurnPluginOptions {
  chatTurns: ChatTurnAdapter;
  bridge: WatchTurnBridge;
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

export function createWatchChatTurnPlugin(
  options: WatchChatTurnPluginOptions,
): OutboxPlugin<WatchChatTurnPayload> {
  return {
    kind: 'watch-chat-turn',
    payloadVersion: 1,
    validate: (raw) => watchChatTurnPayloadSchema.parse(raw),
    async execute(ctx, operation) {
      let transcript = operation.payload.transcript?.trim();
      if (!transcript) {
        const clip = operation.assets.find((asset) => asset.storage === 'external');
        if (!clip) {
          return { status: 'needs_attention', error: 'Watch recording is missing.' };
        }
        try {
          const uri = await ctx.resolveAsset(clip);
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

      try {
        const acceptance = await options.chatTurns.submit(
          {
            target: operation.payload.target,
            generationId: operation.payload.generationId,
            message: transcript,
            responseModality: 'audio',
            canShareLocation: false,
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
      try {
        const result = await options.chatTurns.reconcile({
          target: operation.payload.target,
          generationId: operation.payload.generationId,
          message: transcript,
          responseModality: 'audio',
          canShareLocation: false,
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
    async onDelivered(operation) {
      options.bridge.completeRecording(operation.payload.turnId);
      if (operation.payload.taskIdentifier) {
        options.bridge.endProcessing(operation.payload.taskIdentifier);
      }
    },
    async onDiscard(operation) {
      options.bridge.discardRecording(operation.payload.turnId);
      if (operation.payload.taskIdentifier) {
        options.bridge.endProcessing(operation.payload.taskIdentifier);
      }
    },
  };
}
