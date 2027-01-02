import { createSseDecoder, finishSse, pushSseChunk } from '@hominem/chat';
import type { ResumeImportDiff, ResumeScalarFieldChange, SseResumeEvent } from '@hominem/rpc/types';
import { z } from 'zod';

const fieldValue = z.union([z.string(), z.boolean()]).nullable();

const diffSchema = z.object({
  scalarChanges: z.array(
    z.object({
      field: z.string(),
      group: z.enum(['basics', 'social']),
      label: z.string(),
      current: fieldValue,
      proposed: fieldValue,
    }),
  ) satisfies z.ZodType<ResumeScalarFieldChange[]>,
  listChanges: z.array(
    z.object({
      key: z.string(),
      group: z.enum(['workExperience', 'skills', 'projects']),
      summary: z.string(),
    }),
  ) satisfies z.ZodType<Omit<ResumeImportDiff['listChanges'][number], 'payload'>[]>,
});

const analysisEventSchema = z.object({
  stage: z.enum([
    'queued',
    'pdf-extraction',
    'ai-parse',
    'schema-validation',
    'diffing',
    'done',
    'error',
  ]),
  label: z.string(),
  percent: z.number(),
  error: z.boolean().optional(),
  errorMessage: z.string().optional(),
  diff: diffSchema.optional(),
}) satisfies z.ZodType<Omit<SseResumeEvent, 'diff' | 'jobId'>>;

export type ResumeAnalysis = z.infer<typeof analysisEventSchema>;
export type ResumeDiff = z.infer<typeof diffSchema>;

const parseEvent = (data: string) => analysisEventSchema.parse(JSON.parse(data));
export const isFinished = (event: ResumeAnalysis) => event.stage === 'done' || event.error === true;

/**
 * Follows an analysis to its last event. The API opens with the current state, so a dropped stream
 * (iOS cuts it when the app goes to the background) is recovered by calling this again.
 */
export async function followResumeAnalysis({
  body,
  onEvent,
  signal,
}: {
  body: ReadableStream<Uint8Array> | null;
  onEvent: (event: ResumeAnalysis) => void;
  signal: AbortSignal;
}): Promise<ResumeAnalysis> {
  const reader = body?.getReader();
  if (!reader) {
    throw new Error('The analysis stream is empty');
  }
  const stop = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  const decoder = new TextDecoder();
  let state = createSseDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const decoded = done
        ? finishSse(state, parseEvent)
        : pushSseChunk(state, decoder.decode(value, { stream: true }), parseEvent);
      state = decoded.state;
      for (const output of decoded.outputs) {
        if (output.kind === 'event') {
          onEvent(output.event);
          if (isFinished(output.event)) {
            return output.event;
          }
        }
      }
      if (done) {
        throw new Error('The analysis stream ended early');
      }
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
