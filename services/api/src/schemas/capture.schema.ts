import { z } from 'zod';

import { TaskRecordSchema } from './tasks.schema';

const brainDumpTaskDraftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueAt: z.iso.datetime({ offset: true }).optional(),
});

const brainDumpNoteDraftSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().trim().min(1).max(50000),
});

export const BrainDumpTaskDraftSchema = brainDumpTaskDraftSchema;
export const BrainDumpNoteDraftSchema = brainDumpNoteDraftSchema;

export const BrainDumpProposalSchema = z.object({
  tasks: z.array(brainDumpTaskDraftSchema).max(20),
  notes: z.array(brainDumpNoteDraftSchema).max(20),
  question: z.string().trim().min(1).max(500).optional(),
});

export const BrainDumpExtractInputSchema = z.object({
  text: z.string().trim().min(1).max(20000),
  referenceDate: z.iso.datetime({ offset: true }).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const BrainDumpExtractOutputSchema = z.object({
  captureId: z.uuid(),
  proposal: BrainDumpProposalSchema,
});

export const BrainDumpCommitInputSchema = z
  .object({
    captureId: z.uuid().optional(),
    tasks: z.array(brainDumpTaskDraftSchema).max(20).optional(),
    notes: z.array(brainDumpNoteDraftSchema).max(20).optional(),
  })
  .refine((input) => (input.tasks?.length ?? 0) + (input.notes?.length ?? 0) > 0, {
    message: 'Save at least one task or note',
  });

export const BrainDumpCommitOutputSchema = z.object({
  tasks: z.array(TaskRecordSchema).max(20),
  notes: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().nullable(),
        content: z.string(),
        createdAt: z.string(),
        updatedAt: z.string(),
      }),
    )
    .max(20),
});

export const BrainDumpCaptureParamSchema = z.object({ captureId: z.uuid() });

export const BrainDumpCaptureStateSchema = z.object({
  captureId: z.uuid(),
  status: z.enum(['draft', 'saved']),
  proposal: BrainDumpProposalSchema,
  result: BrainDumpCommitOutputSchema.nullable(),
});
