import { ChatRepository, ChatSpeechRunRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { logger } from '@hominem/telemetry';

import { sweepSpokenAudio } from './spoken-audio-ledger';

const SWEEP_EVERY_MS = 60 * 1000;
let timer: ReturnType<typeof setInterval> | null = null;

// Audio whose hold ran out without the phone ever saying whether it was heard. Nothing is stored
// for it, and its run is marked so the gap shows up when this is measured later.
export async function recordUnreported(
  lost: ReadonlyArray<{ generationId: string; userId: string }>,
): Promise<void> {
  await Promise.all(
    lost.map(async ({ generationId, userId }) => {
      try {
        const run = await ChatRepository.getGenerationRunById(db, generationId, userId);
        if (!run?.assistantMessageId) return;
        const speechRun = await ChatSpeechRunRepository.getLatestByMessageId(
          db,
          run.assistantMessageId,
          userId,
        );
        if (!speechRun) return;
        const recorded = await ChatSpeechRunRepository.recordHeard(db, {
          id: speechRun.id,
          heardStatus: 'unreported',
          generatedClipCount: speechRun.generatedClipCount,
          unheardReason: 'no_report',
          audioStored: false,
        });
        if (recorded) {
          logger.info('chat_speech_audio_unheard', {
            speechRunId: recorded.id,
            generationId,
            heardStatus: 'unreported',
            reason: 'no_report',
            generatedClips: recorded.generatedClipCount,
            characterCount: recorded.characterCount,
          });
        }
      } catch (error) {
        logger.warn('chat_speech_unreported_failed', {
          generationId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    }),
  );
}

// Starts the sweep the first time audio is held, so a process that never speaks never runs it.
// Holds pushed out to make room are recorded straight away.
export function startSpokenAudioSweeper(
  lost: ReadonlyArray<{ generationId: string; userId: string }> = [],
): void {
  if (lost.length > 0) void recordUnreported(lost);
  if (timer) return;
  timer = setInterval(() => {
    void recordUnreported(sweepSpokenAudio());
  }, SWEEP_EVERY_MS);
  timer.unref();
}
