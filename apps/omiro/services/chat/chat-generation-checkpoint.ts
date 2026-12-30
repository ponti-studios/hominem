import {
  parseGenerationClientCheckpoint,
  toGenerationClientCheckpoint,
} from '@hominem/chat/client';
import type { GenerationClientCheckpoint, GenerationClientState } from '@hominem/chat/client';
import { z } from 'zod';

import { storage } from '~/services/storage/mmkv';

import { toGenerationStage, type ChatGenerationState } from './chat-generation';

const retryInputSchema = z.strictObject({
  message: z.string(),
  fileIds: z.array(z.string()).optional(),
  responseModality: z.enum(['text', 'audio']).optional(),
});

function generationStorageKey(chatId: string) {
  return `chat-generation:${chatId}`;
}

function readStoredCheckpoint(chatId: string) {
  const raw = storage.getString(generationStorageKey(chatId));
  if (!raw) {
    return null;
  }

  const { userMessageId, targetMessageId, retryInput, ...rest } = z
    .looseObject({
      userMessageId: z.unknown().optional(),
      targetMessageId: z.unknown().optional(),
      retryInput: z.unknown().optional(),
    })
    .parse(JSON.parse(raw));
  const checkpoint = parseGenerationClientCheckpoint(rest);
  const parsedRetryInput = retryInputSchema.safeParse(retryInput);

  return {
    checkpoint,
    ...(typeof userMessageId === 'string' ? { userMessageId } : {}),
    ...(typeof targetMessageId === 'string' ? { targetMessageId } : {}),
    ...(parsedRetryInput.success ? { retryInput: parsedRetryInput.data } : {}),
  };
}

export function restoreGenerationCheckpoint(chatId: string): ChatGenerationState | null {
  try {
    const stored = readStoredCheckpoint(chatId);
    if (!stored) {
      return null;
    }

    const { checkpoint, userMessageId, targetMessageId, retryInput } = stored;
    if (checkpoint.phase === 'committed' || checkpoint.phase === 'cancelled') {
      clearGenerationCheckpoint(chatId);
      return null;
    }

    return {
      id: checkpoint.generationId,
      chatId,
      stage: toGenerationStage(checkpoint.phase),
      lastDurableSequence: checkpoint.lastDurableSequence,
      ...(userMessageId ? { userMessageId } : {}),
      ...(targetMessageId ? { targetMessageId } : {}),
      ...(retryInput ? { retryInput } : {}),
    };
  } catch {
    clearGenerationCheckpoint(chatId);
    return null;
  }
}

// What this module last put in storage, per chat. The chat hook and the client's checkpoint store
// both save on every streamed token, so each has to see what the other wrote.
const lastWritten = new Map<string, { checkpoint: string; stored: string }>();

type CheckpointDetails = Pick<
  ChatGenerationState,
  'userMessageId' | 'targetMessageId' | 'retryInput'
>;

function writeCheckpoint(
  chatId: string,
  checkpoint: GenerationClientCheckpoint,
  { userMessageId, targetMessageId, retryInput }: CheckpointDetails,
) {
  const stored = JSON.stringify({
    ...checkpoint,
    ...(userMessageId ? { userMessageId } : {}),
    ...(targetMessageId ? { targetMessageId } : {}),
    ...(retryInput ? { retryInput } : {}),
  });
  if (lastWritten.get(chatId)?.stored === stored) {
    return;
  }
  storage.set(generationStorageKey(chatId), stored);
  lastWritten.set(chatId, { checkpoint: JSON.stringify(checkpoint), stored });
}

export function persistGenerationCheckpoint(
  chatId: string,
  state: Pick<ChatGenerationState, 'id' | 'stage' | 'lastDurableSequence'> & CheckpointDetails,
) {
  const checkpoint = parseGenerationClientCheckpoint({
    generationId: state.id,
    phase: state.stage === 'stopping' ? 'cancel_requested' : state.stage,
    lastDurableSequence: state.lastDurableSequence,
  });
  writeCheckpoint(chatId, checkpoint, state);
}

export function clearGenerationCheckpoint(chatId: string) {
  lastWritten.delete(chatId);
  storage.remove(generationStorageKey(chatId));
}

export function createGenerationCheckpointStore(chatId: string) {
  return {
    get: (_generationId: string) => {
      try {
        return readStoredCheckpoint(chatId)?.checkpoint ?? null;
      } catch {
        return null;
      }
    },
    set: (state: GenerationClientState) => {
      const checkpoint = toGenerationClientCheckpoint(state);
      // Checked before reading storage: nothing to add if this checkpoint is already in it.
      if (lastWritten.get(chatId)?.checkpoint === JSON.stringify(checkpoint)) {
        return;
      }
      let details: CheckpointDetails = {};
      try {
        const stored = readStoredCheckpoint(chatId);
        details = {
          userMessageId: stored?.userMessageId,
          targetMessageId: stored?.targetMessageId,
          retryInput: state.lastDurableSequence === 0 ? stored?.retryInput : undefined,
        };
      } catch {}
      writeCheckpoint(chatId, checkpoint, details);
    },
    remove: (_generationId: string) => clearGenerationCheckpoint(chatId),
  };
}
