import type { SpeechHeardReport } from '@hominem/chat/schemas';

import type { SpokenAudio } from './speech-stream';

// A spoken reply is made while the model writes, but only the phone knows whether anyone heard it.
// So the audio is not stored when the reply commits. It waits here, in memory, for the phone's
// report: heard to the end means it is stored for replay, anything else means it is dropped and
// only a record that it was made and not heard is kept.
//
// This lives in one process. If the report reaches another instance, or never comes, the audio is
// simply not there when the report lands (or the hold runs out): nothing is stored and the run is
// recorded as unreported. That is the safe direction to fail in.

export type { SpeechHeardReport };

type Held = {
  userId: string;
  chatId: string;
  characterCount: number;
  audio: SpokenAudio;
  expiresAt: number;
};

type Early = { userId: string; report: SpeechHeardReport; expiresAt: number };

// Long enough for a long reply to be heard and reported. Short enough that audio nobody reports
// on does not pile up in memory.
export const HOLD_MS = 10 * 60 * 1000;
const MAX_HELD = 200;

const held = new Map<string, Held>();
// A report can arrive before the reply commits (someone taps stop while it is still being
// written), so it waits here for the commit to find it.
const early = new Map<string, Early>();

export function holdSpokenAudio(
  generationId: string,
  entry: Omit<Held, 'expiresAt'>,
  now = Date.now(),
): Array<{ generationId: string; userId: string }> {
  held.set(generationId, { ...entry, expiresAt: now + HOLD_MS });
  // Past the cap the oldest holds go first, and are handed back so they can be recorded as lost.
  const evicted: Array<{ generationId: string; userId: string }> = [];
  while (held.size > MAX_HELD) {
    const oldest = held.keys().next().value;
    if (oldest === undefined) break;
    const gone = held.get(oldest);
    held.delete(oldest);
    if (gone) evicted.push({ generationId: oldest, userId: gone.userId });
  }
  return evicted;
}

export function takeHeldAudio(generationId: string, userId: string): Held | null {
  const entry = held.get(generationId);
  if (!entry || entry.userId !== userId) return null;
  held.delete(generationId);
  return entry;
}

export function rememberEarlyReport(
  generationId: string,
  userId: string,
  report: SpeechHeardReport,
  now = Date.now(),
): void {
  early.set(generationId, { userId, report, expiresAt: now + HOLD_MS });
}

export function takeEarlyReport(generationId: string, userId: string): SpeechHeardReport | null {
  const entry = early.get(generationId);
  if (!entry || entry.userId !== userId) return null;
  early.delete(generationId);
  return entry.report;
}

// Drops everything whose time is up. The audio holds are returned so the runs they belong to can
// be recorded as never reported.
export function sweepSpokenAudio(
  now = Date.now(),
): Array<{ generationId: string; userId: string }> {
  const expired: Array<{ generationId: string; userId: string }> = [];
  for (const [generationId, entry] of held) {
    if (entry.expiresAt <= now) {
      held.delete(generationId);
      expired.push({ generationId, userId: entry.userId });
    }
  }
  for (const [generationId, entry] of early) {
    if (entry.expiresAt <= now) early.delete(generationId);
  }
  return expired;
}

export function resetSpokenAudioLedger(): void {
  held.clear();
  early.clear();
}

export function heldSpokenAudioCount(): number {
  return held.size;
}
