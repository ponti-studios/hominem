/**
 * JS-only cost of the Thames-migrated speech voice helpers, through the real
 * modules (MMKV is the in-memory test mock, so storage cost is excluded).
 * Follows the generation-checkpoint bench pattern: timed loops, median shown.
 *
 *   pnpm --filter @hominem/omiro exec vitest run -c vitest.bench.config.ts
 */
import { writeFileSync } from 'node:fs';

import { expect, it, vi } from 'vitest';

vi.mock('~/services/storage/mmkv', async () =>
  (await import('../tests/mocks/mmkv')).mockMmkvModule(),
);

const { groupVoices, parseVoice } = await import('~/services/chat/speech-voice');
const { speechModelFor, speechVoiceFor, SPEECH_MODELS } =
  await import('~/services/chat/speech-catalog');
const { createSavedValue } = await import('~/services/storage/saved-value');
const { storage } = await import('~/services/storage/mmkv');
const { z } = await import('zod');

const VOICES = [
  ...Array.from({ length: 54 }, (_, i) => `af_voice${i}`),
  ...Array.from({ length: 20 }, (_, i) => `bf_voice${i}`),
  ...Array.from({ length: 10 }, (_, i) => `GeminiVoice${i}`),
];

function medianMs(run: () => void, runs = 25): number {
  run(); // warmup
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)] ?? 0;
}

it('cost of migrated speech-voice helpers', async () => {
  const picked = createSavedValue({
    key: 'bench_picked',
    schema: z.record(z.string(), z.string()),
    fallback: {},
  });
  storage.set(
    'bench_picked',
    JSON.stringify(Object.fromEntries(SPEECH_MODELS.map((m) => [m.id, m.defaultVoice]))),
  );
  await picked.get();

  const rows = [
    {
      op: `parseVoice x${VOICES.length}`,
      medianMs: Number(
        medianMs(() => {
          for (const voice of VOICES) {
            parseVoice(voice);
          }
        }).toFixed(3),
      ),
    },
    {
      op: `groupVoices x${VOICES.length}`,
      medianMs: Number(medianMs(() => groupVoices(VOICES, '', 'af_voice0')).toFixed(3)),
    },
    {
      op: 'groupVoices with query',
      medianMs: Number(medianMs(() => groupVoices(VOICES, 'voice4', 'af_voice0')).toFixed(3)),
    },
    {
      op: 'speechModelFor+speechVoiceFor per model',
      medianMs: Number(
        medianMs(() => {
          for (const model of SPEECH_MODELS) {
            speechVoiceFor(model.id, { [model.id]: model.defaultVoice });
            speechModelFor(model.id);
          }
        }, 200).toFixed(3),
      ),
    },
    {
      op: 'saved-value get() uncached JSON+zod parse (pre-fix simulation)',
      medianMs: Number(
        medianMs(() => {
          const raw = storage.getString('bench_picked');
          if (raw !== undefined) {
            z.record(z.string(), z.string()).safeParse(JSON.parse(raw));
          }
        }, 200).toFixed(3),
      ),
    },
    {
      op: 'saved-value get() object setting',
      medianMs: Number(
        medianMs(() => {
          void picked.get();
        }, 200).toFixed(3),
      ),
    },
  ];
  expect(rows.every((row) => row.medianMs >= 0)).toBe(true);
  console.table(rows);
  if (process.env.BENCH_OUT) {
    writeFileSync(process.env.BENCH_OUT, JSON.stringify(rows));
  }
});
