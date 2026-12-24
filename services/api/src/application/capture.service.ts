// Brain-dump capture: one structured pass turns a free-form dump into reviewable task and
// note drafts. Nothing is persisted until `commitBrainDump` applies the user-approved edits.
import { randomUUID } from 'node:crypto';

import {
  createStructuredChatCompletion,
  getStructuredOutputUsage,
  normalizeOpenRouterError,
  StructuredOutputError,
  TASK_EXTRACTION_MODEL,
  type AIUsageMetrics,
  type OpenRouterClientOptions,
} from '@hominem/ai';
import { CaptureProposalRepository } from '@hominem/db/capture';
import { db } from '@hominem/db/core';
import { NotFoundError } from '@hominem/db/errors';
import type { TaskRecord } from '@hominem/db/tasks';
import type { Json } from '@hominem/db/types';
import { logger } from '@hominem/telemetry';
import { z } from 'zod';

import {
  BrainDumpCommitOutputSchema,
  BrainDumpProposalSchema,
  type BrainDumpCommitInputSchema,
  type BrainDumpExtractInputSchema,
} from '../schemas/capture.schema';
import { assertAIUsageAllowed, recordAIUsageEvent, startAIUsageTimer } from './ai-usage.service';
import { NoteService } from './notes.service';
import { formatVoiceTaskReferenceDate, normalizeVoiceTaskDueAt } from './task-extraction.service';
import { persistExtractedTasks } from './tasks.service';

type BrainDumpExtractInput = z.infer<typeof BrainDumpExtractInputSchema> &
  OpenRouterClientOptions & { model?: string };
type BrainDumpCommitInput = z.infer<typeof BrainDumpCommitInputSchema>;

type BrainDumpTaskDraft = {
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high';
  dueAt?: string;
};

type BrainDumpNoteDraft = {
  title?: string;
  content: string;
};

export type BrainDumpProposal = {
  tasks: BrainDumpTaskDraft[];
  notes: BrainDumpNoteDraft[];
  question?: string;
};

export type BrainDumpExtractionResult = {
  proposal: BrainDumpProposal;
  usage: AIUsageMetrics | null;
};

export type BrainDumpCommitResult = {
  tasks: TaskRecord[];
  notes: Array<{
    id: string;
    title: string | null;
    content: string;
    createdAt: string;
    updatedAt: string;
  }>;
};

const RawBrainDumpSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string().nullable().optional(),
        description: z.string().nullable().optional(),
        priority: z.enum(['low', 'medium', 'high']).nullable().optional(),
        dueAt: z.string().nullable().optional(),
      }),
    )
    .max(20)
    .optional()
    .default([]),
  notes: z
    .array(
      z.object({
        title: z.string().nullable().optional(),
        content: z.string().nullable().optional(),
      }),
    )
    .max(20)
    .optional()
    .default([]),
  question: z.string().nullable().optional(),
});

const ISO_DATETIME_WITH_OFFSET = z.iso.datetime({ offset: true });

export function parseBrainDumpExtractionOutput(
  value: unknown,
  timezone?: string,
): { proposal: BrainDumpProposal } {
  const parsed = RawBrainDumpSchema.parse(value);

  const tasks = parsed.tasks.flatMap((task): BrainDumpTaskDraft[] => {
    const title = task.title?.trim().slice(0, 120);
    if (!title) return [];

    const draft: BrainDumpTaskDraft = { title };
    const description = task.description?.trim().slice(0, 2000);
    if (description) draft.description = description;
    if (task.priority) draft.priority = task.priority;

    if (task.dueAt) {
      const normalized = normalizeVoiceTaskDueAt(task.dueAt.trim(), timezone);
      if (ISO_DATETIME_WITH_OFFSET.safeParse(normalized).success) {
        draft.dueAt = normalized;
      }
    }

    return [draft];
  });

  const notes = parsed.notes.flatMap((note): BrainDumpNoteDraft[] => {
    const content = note.content?.trim().slice(0, 50000);
    if (!content) return [];

    const title = note.title?.trim().slice(0, 200);
    return [{ ...(title ? { title } : {}), content }];
  });

  const question = parsed.question?.trim().slice(0, 500);
  return {
    proposal: {
      tasks,
      notes,
      ...(question ? { question } : {}),
    },
  };
}

function formatReferenceContext(referenceDate: string, timezone?: string): string {
  const referenceLabel = formatVoiceTaskReferenceDate(referenceDate, timezone);
  const parsed = new Date(referenceDate);
  if (Number.isNaN(parsed.getTime())) {
    return `Reference date/time: ${referenceLabel}${timezone ? ` (timezone: ${timezone})` : ''}`;
  }

  try {
    const weekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      timeZone: timezone ?? 'UTC',
    }).format(parsed);
    return `Reference date/time: ${referenceLabel} (${weekday}${timezone ? `, timezone ${timezone}` : ''})`;
  } catch {
    return `Reference date/time: ${referenceLabel}${timezone ? ` (timezone: ${timezone})` : ''}`;
  }
}

export async function extractBrainDump(
  input: BrainDumpExtractInput,
  systemPrompt: string,
): Promise<BrainDumpExtractionResult> {
  const contextHeader = formatReferenceContext(
    input.referenceDate ?? new Date().toISOString(),
    input.timezone,
  );

  try {
    const { output, usage } = await createStructuredChatCompletion(
      {
        model: input.model ?? TASK_EXTRACTION_MODEL,
        schema: RawBrainDumpSchema,
        schemaName: 'brain_dump_extraction',
        schemaDescription: 'Tasks and notes extracted from a user brain dump.',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `${contextHeader}\n\n${input.text}` },
        ],
      },
      input,
    );

    return {
      ...parseBrainDumpExtractionOutput(output, input.timezone),
      usage,
    };
  } catch (error) {
    if (error instanceof StructuredOutputError) throw error;
    throw normalizeOpenRouterError(error);
  }
}

const noteService = new NoteService();

/**
 * Shared extract-with-metering entry point for both RPC and MCP. Enforces the user's AI
 * allowance, records usage under the existing task_extract feature with kind brain_dump, and
 * stores the proposal so the chat card can show a saved receipt after reload.
 */
function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value));
}

export async function extractBrainDumpForUser(
  userId: string,
  input: BrainDumpExtractInput,
  systemPrompt: string,
): Promise<{ captureId: string; proposal: BrainDumpProposal }> {
  await assertAIUsageAllowed(userId);

  const eventId = randomUUID();
  const getDurationMs = startAIUsageTimer();
  // Usage rows share the existing task extraction feature; a new one needs a migration.
  const event = {
    eventId,
    userId,
    feature: 'task_extract' as const,
    operation: 'structured_output' as const,
    metadata: { kind: 'brain_dump' },
  };

  let extraction: BrainDumpExtractionResult;
  try {
    extraction = await extractBrainDump(input, systemPrompt);
  } catch (error) {
    await recordAIUsageEvent({
      ...event,
      usage: getStructuredOutputUsage(error),
      status: 'failed',
      error,
      durationMs: getDurationMs(),
    });
    logger.error('ai_brain_dump_extract_failed', {
      operation: 'ai.brain_dump_extract',
      failureType: 'ai.brain_dump_extract.failed',
      error_name: error instanceof Error ? error.name : 'unknown',
    });
    throw error;
  }

  await recordAIUsageEvent({
    ...event,
    usage: extraction.usage,
    status: 'succeeded',
    durationMs: getDurationMs(),
  });
  const capture = await CaptureProposalRepository.create(db, {
    ownerId: userId,
    proposal: toJson(extraction.proposal),
  });
  return { captureId: capture.id, proposal: extraction.proposal };
}

export async function getCaptureProposal(ownerUserId: string, captureId: string) {
  const record = await CaptureProposalRepository.getOwned(db, {
    id: captureId,
    userId: ownerUserId,
  });
  if (!record) return null;

  return {
    captureId: record.id,
    status: record.status,
    proposal: BrainDumpProposalSchema.parse(record.proposal),
    result: record.result === null ? null : BrainDumpCommitOutputSchema.parse(record.result),
  };
}

export async function commitBrainDump(
  ownerUserId: string,
  input: BrainDumpCommitInput,
): Promise<BrainDumpCommitResult> {
  if (input.captureId) {
    const existing = await CaptureProposalRepository.getOwned(db, {
      id: input.captureId,
      userId: ownerUserId,
    });
    if (!existing) {
      throw new NotFoundError('CaptureProposal', { captureId: input.captureId });
    }
    if (existing.status === 'saved' && existing.result !== null) {
      return BrainDumpCommitOutputSchema.parse(existing.result);
    }
  }

  const taskDrafts = input.tasks ?? [];
  const noteDrafts = input.notes ?? [];

  const persistedTasks =
    taskDrafts.length > 0
      ? await persistExtractedTasks(ownerUserId, { tasks: taskDrafts })
      : { groups: [], tasks: [] };

  const notes: BrainDumpCommitResult['notes'] = [];
  for (const draft of noteDrafts) {
    const note = await noteService.createNote(ownerUserId, {
      ...(draft.title ? { title: draft.title } : {}),
      content: draft.content,
    });
    notes.push({
      id: note.id,
      title: note.title,
      content: note.content,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    });
  }

  const result: BrainDumpCommitResult = { tasks: persistedTasks.tasks, notes };
  if (input.captureId) {
    const saved = await CaptureProposalRepository.markSaved(db, {
      id: input.captureId,
      userId: ownerUserId,
      result: toJson(result),
    });
    if (!saved) {
      throw new NotFoundError('CaptureProposal', { captureId: input.captureId });
    }
  }
  return result;
}
