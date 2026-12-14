import { ChatRepository, ChatSpeechRunRepository } from '@hominem/db/chats';
import type { ChatSpeechHeardStatus } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { fileStorageService } from '@hominem/storage';
import { logger } from '@hominem/telemetry';

import {
  HOLD_MS,
  rememberEarlyReport,
  takeEarlyReport,
  takeHeldAudio,
  type SpeechHeardReport,
} from './spoken-audio-ledger';
import { recordUnreported } from './spoken-audio-sweeper';

// The speech run is written right after the reply commits, so a report that lands in that gap
// waits a moment for it.
const RUN_LOOKUP_ATTEMPTS = 8;
const RUN_LOOKUP_DELAY_MS = 150;

// A hold starts a moment before the commit is written down, and the sweep that ends it can only
// mark a run that already exists. A run saved this close to the end of its hold can miss both.
const LATE_SAVE_MARGIN_MS = 60 * 1000;

export type SpeechHeardOutcome = 'recorded' | 'deferred' | 'not_found';

function heardStatusFor(report: SpeechHeardReport): Exclude<ChatSpeechHeardStatus, 'not_tracked'> {
  if (report.heardToEnd) return 'heard';
  return report.heardClips > 0 ? 'partial' : 'unheard';
}

async function findSpeechRun(messageId: string, userId: string) {
  for (let attempt = 0; attempt < RUN_LOOKUP_ATTEMPTS; attempt += 1) {
    const run = await ChatSpeechRunRepository.getLatestByMessageId(db, messageId, userId);
    if (run) return run;
    await new Promise((resolve) => setTimeout(resolve, RUN_LOOKUP_DELAY_MS));
  }
  return null;
}

// What the phone says about a spoken reply: how much of it was heard, and why it stopped. A reply
// heard to the end has its audio stored for replay. Anything less is recorded as audio that was
// made and not heard, and nothing is stored for it.
export async function recordSpeechHeard(input: {
  userId: string;
  chatId: string;
  generationId: string;
  report: SpeechHeardReport;
}): Promise<SpeechHeardOutcome> {
  const generation = await ChatRepository.getGenerationRunById(
    db,
    input.generationId,
    input.userId,
  );
  if (!generation || generation.chatId !== input.chatId) return 'not_found';

  // Still being written: the reply has not committed, so there is no run to record against yet.
  // The commit will find this report.
  if (!generation.assistantMessageId) {
    rememberEarlyReport(input.generationId, input.userId, input.report);
    return 'deferred';
  }

  const speechRun = await findSpeechRun(generation.assistantMessageId, input.userId);
  if (!speechRun) {
    rememberEarlyReport(input.generationId, input.userId, input.report);
    return 'deferred';
  }

  const heardStatus = heardStatusFor(input.report);
  const held = takeHeldAudio(input.generationId, input.userId);
  let audioStored = false;
  if (heardStatus === 'heard' && held) {
    try {
      const stored = await fileStorageService.storeFile(
        held.audio.buffer,
        held.audio.mimeType,
        input.userId,
        { originalName: 'reply.mp3' },
      );
      audioStored = await ChatRepository.attachAudioFile(db, {
        chatId: input.chatId,
        messageId: generation.assistantMessageId,
        file: {
          type: 'audio',
          fileId: stored.id,
          url: stored.url,
          filename: stored.originalName,
          mimeType: held.audio.mimeType,
          size: held.audio.buffer.byteLength,
        },
      });
    } catch (error) {
      logger.warn('chat_speech_audio_store_failed', {
        speechRunId: speechRun.id,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }

  const recorded = await ChatSpeechRunRepository.recordHeard(db, {
    id: speechRun.id,
    heardStatus,
    generatedClipCount: speechRun.generatedClipCount ?? input.report.generatedClips,
    heardClipCount: input.report.heardClips,
    unheardReason: heardStatus === 'heard' ? null : input.report.reason,
    audioStored,
  });
  if (recorded && heardStatus !== 'heard') {
    // The log that lets wasted audio be found and cut down later.
    logger.info('chat_speech_audio_unheard', {
      speechRunId: recorded.id,
      generationId: input.generationId,
      heardStatus,
      reason: input.report.reason,
      generatedClips: recorded.generatedClipCount,
      heardClips: recorded.heardClipCount,
      characterCount: recorded.characterCount,
    });
  }
  return 'recorded';
}

// Closes what the usual paths miss once a waiting run has been saved: a report that came while
// there was no run to record it against, or a save so late that nothing will ever report on it.
export async function settleSavedSpeechRun(input: {
  userId: string;
  generationId: string;
  committedAt: Date;
}): Promise<void> {
  const report = takeEarlyReport(input.generationId, input.userId);
  if (report) {
    const generation = await ChatRepository.getGenerationRunById(
      db,
      input.generationId,
      input.userId,
    );
    if (!generation) return;
    await recordSpeechHeard({
      userId: input.userId,
      chatId: generation.chatId,
      generationId: input.generationId,
      report,
    });
    return;
  }
  if (Date.now() - input.committedAt.getTime() < HOLD_MS - LATE_SAVE_MARGIN_MS) return;
  takeHeldAudio(input.generationId, input.userId);
  await recordUnreported([{ generationId: input.generationId, userId: input.userId }]);
}
