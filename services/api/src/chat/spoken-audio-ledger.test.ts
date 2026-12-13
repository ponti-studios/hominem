import { afterEach, describe, expect, it } from 'vitest';

import {
  heldSpokenAudioCount,
  holdSpokenAudio,
  HOLD_MS,
  rememberEarlyReport,
  resetSpokenAudioLedger,
  sweepSpokenAudio,
  takeEarlyReport,
  takeHeldAudio,
} from './spoken-audio-ledger';

const audio = {
  buffer: Buffer.from('a'),
  mimeType: 'audio/mpeg',
  generationId: null,
  clipCount: 1,
};
const entry = (userId = 'user-1') => ({ userId, chatId: 'chat-1', characterCount: 10, audio });
const report = {
  generatedClips: 3,
  heardClips: 1,
  heardToEnd: false,
  reason: 'stopped' as const,
};

describe('spoken audio ledger', () => {
  afterEach(() => resetSpokenAudioLedger());

  it('gives held audio back once, and only to its owner', () => {
    holdSpokenAudio('gen-1', entry());

    expect(takeHeldAudio('gen-1', 'someone-else')).toBeNull();
    expect(takeHeldAudio('gen-1', 'user-1')?.audio).toBe(audio);
    expect(takeHeldAudio('gen-1', 'user-1')).toBeNull();
  });

  it('forgets audio nobody reported on once its hold is up, and says which it forgot', () => {
    holdSpokenAudio('gen-old', entry(), 1_000);
    holdSpokenAudio('gen-new', entry(), 1_000 + HOLD_MS);

    const expired = sweepSpokenAudio(1_000 + HOLD_MS);

    expect(expired).toEqual([{ generationId: 'gen-old', userId: 'user-1' }]);
    expect(heldSpokenAudioCount()).toBe(1);
  });

  it('pushes out the oldest holds past the cap, and says which', () => {
    const evicted: string[] = [];
    for (let index = 0; index < 205; index += 1) {
      for (const lost of holdSpokenAudio(`gen-${index}`, entry())) evicted.push(lost.generationId);
    }

    expect(heldSpokenAudioCount()).toBe(200);
    expect(evicted).toEqual(['gen-0', 'gen-1', 'gen-2', 'gen-3', 'gen-4']);
  });

  it('keeps a report that came early for the commit to find, once, for its owner only', () => {
    rememberEarlyReport('gen-1', 'user-1', report);

    expect(takeEarlyReport('gen-1', 'someone-else')).toBeNull();
    expect(takeEarlyReport('gen-1', 'user-1')).toEqual(report);
    expect(takeEarlyReport('gen-1', 'user-1')).toBeNull();
  });

  it('drops an early report nobody claimed', () => {
    rememberEarlyReport('gen-1', 'user-1', report, 1_000);

    sweepSpokenAudio(1_000 + HOLD_MS);

    expect(takeEarlyReport('gen-1', 'user-1')).toBeNull();
  });
});
