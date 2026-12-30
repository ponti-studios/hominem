/**
 * Counts the storage work one streamed reply costs, through the real `ChatClient` and checkpoint
 * functions. The subscriber does what `useChatGeneration` does on every event. Storage is an
 * in-memory map, so the times are JS only and leave out MMKV itself.
 *
 *   pnpm --filter @hominem/omiro exec vitest run -c vitest.bench.config.ts
 */
import { writeFileSync } from 'node:fs';

import { ChatClient } from '@hominem/chat/client';
import { expect, it, vi } from 'vitest';

import { toGenerationStage } from '~/services/chat/chat-generation';
import {
  createGenerationCheckpointStore,
  persistGenerationCheckpoint,
} from '~/services/chat/chat-generation-checkpoint';
import { storage } from '~/services/storage/mmkv';

vi.mock('~/services/storage/mmkv', async () =>
  (await import('../tests/mocks/mmkv')).mockMmkvModule(),
);

async function streamReply(deltas: number, persist: boolean) {
  const frame = (sequence: number | null, payload: object) =>
    `data: ${JSON.stringify({ version: 1, generationId: 'gen-1', sequence, payload })}\n\n`;
  const events = [
    frame(1, { type: 'generation.accepted', chatId: 'chat-1' }),
    frame(2, { type: 'generation.phase_changed', phase: 'running' }),
    ...Array.from({ length: deltas }, () => frame(null, { type: 'text-delta', text: 'word ' })),
  ];
  const client = new ChatClient({
    baseUrl: 'https://bench.test',
    ...(persist ? { checkpointStore: createGenerationCheckpointStore('chat-1') } : {}),
    transport: {
      request: async () => new Response(),
      stream: async ({ onChunk }) => {
        // Network chunks arrive in separate ticks. Without the yield the writes collapse together.
        for (const event of events) {
          onChunk(event);
          await new Promise((resolve) => setImmediate(resolve));
        }
        onChunk('data: [DONE]\n\n');
        return { ok: true, status: 200 };
      },
    },
  });
  const startedAt = performance.now();
  const controller = client.send({ chatId: 'chat-1', message: 'hi', generationId: 'gen-1' });
  if (persist) {
    controller.subscribe((state) =>
      persistGenerationCheckpoint('chat-1', {
        id: state.generationId,
        stage: toGenerationStage(state.phase),
        lastDurableSequence: state.lastDurableSequence,
      }),
    );
  }
  await controller.done.catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { ms: performance.now() - startedAt, text: controller.state.text };
}

it('storage cost per streamed reply', async () => {
  const write = vi.spyOn(storage, 'set');
  const read = vi.spyOn(storage, 'getString');
  await streamReply(200, true);

  const rows = [];
  for (const deltas of [250, 1000, 4000]) {
    const bare = await streamReply(deltas, false);
    write.mockClear();
    read.mockClear();
    const persisted = await streamReply(deltas, true);
    expect(persisted.text).toHaveLength(deltas * 5);
    rows.push({
      deltas,
      writes: write.mock.calls.length,
      reads: read.mock.calls.length,
      bareMs: Number(bare.ms.toFixed(1)),
      persistedMs: Number(persisted.ms.toFixed(1)),
    });
  }
  console.table(rows);
  if (process.env.BENCH_OUT) writeFileSync(process.env.BENCH_OUT, JSON.stringify(rows));
});
