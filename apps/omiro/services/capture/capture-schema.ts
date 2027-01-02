import type { BrainDumpExtractOutput, BrainDumpProposal } from '@hominem/rpc/types';
import { z } from 'zod';

const proposalSchema = z.object({
  tasks: z.array(
    z.object({
      title: z.string(),
      description: z.string().optional(),
      priority: z.enum(['low', 'medium', 'high']).optional(),
      dueAt: z.string().optional(),
    }),
  ),
  notes: z.array(z.object({ title: z.string().optional(), content: z.string() })),
  question: z.string().optional(),
}) satisfies z.ZodType<BrainDumpProposal>;

export const extractedSchema = z.object({
  captureId: z.string(),
  proposal: proposalSchema,
}) satisfies z.ZodType<BrainDumpExtractOutput>;

export const savedItemsSchema = z.object({
  tasks: z.array(z.object({ id: z.string(), title: z.string(), dueAt: z.string().nullable() })),
  notes: z.array(z.object({ id: z.string(), title: z.string().nullable(), content: z.string() })),
});

export type SavedItems = z.infer<typeof savedItemsSchema>;

export const captureStateSchema = z.object({
  status: z.enum(['draft', 'saved']),
  result: savedItemsSchema.nullable(),
});

export type CaptureState = z.infer<typeof captureStateSchema>;
