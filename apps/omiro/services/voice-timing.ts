import { logger } from '@hominem/telemetry';

const ORDER = ['stop', 'transcribed', 'sent', 'first-words', 'reply-committed', 'playing'] as const;
type VoiceTimingMark = (typeof ORDER)[number];

let marks: Partial<Record<VoiceTimingMark, number>> | null = null;

export function markVoiceTiming(mark: VoiceTimingMark) {
  const now = Date.now();
  if (mark === 'stop') {
    marks = { stop: now };
    return;
  }
  if (!marks || marks[mark] !== undefined) {
    return;
  }
  marks[mark] = now;
  if (mark !== 'playing') {
    return;
  }
  const steps: Record<string, number> = {};
  let previous = marks.stop ?? now;
  for (const name of ORDER.slice(1)) {
    const at = marks[name];
    if (at !== undefined) {
      steps[name] = at - previous;
      previous = at;
    }
  }
  logger.info('[voice-timing] turn', { ...steps, totalMs: now - (marks.stop ?? now) });
  marks = null;
}
