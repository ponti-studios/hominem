import { MAX_CAPTURE_NOTES, MAX_CAPTURE_TASKS, type BlockDraft } from '@hominem/chat';

import { commitBrainDump, extractBrainDumpForUser } from '../../application/capture.service';
import { BRAIN_DUMP_EXTRACTION_PROMPT } from '../../rpc/prompts';
import {
  BrainDumpCommitInputSchema,
  BrainDumpCommitOutputSchema,
  BrainDumpExtractInputSchema,
  BrainDumpExtractOutputSchema,
} from '../../schemas/capture.schema';
import { registerTool } from '../tool-registry';

function brainDumpProposalBlock(output: unknown): BlockDraft | null {
  const { captureId, proposal } = BrainDumpExtractOutputSchema.parse(output);
  if (proposal.tasks.length === 0 && proposal.notes.length === 0) return null;

  const tasks = proposal.tasks.slice(0, MAX_CAPTURE_TASKS).map((task, index) => ({
    id: `task-${index + 1}`,
    title: task.title,
    ...(task.description ? { description: task.description } : {}),
    ...(task.priority ? { priority: task.priority } : {}),
    ...(task.dueAt ? { dueAt: task.dueAt } : {}),
  }));
  const notes = proposal.notes.slice(0, MAX_CAPTURE_NOTES).map((note, index) => ({
    id: `note-${index + 1}`,
    ...(note.title ? { title: note.title } : {}),
    content: note.content,
  }));

  const taskCount = `${tasks.length} task${tasks.length === 1 ? '' : 's'}`;
  const noteCount = `${notes.length} note${notes.length === 1 ? '' : 's'}`;
  const title = 'Brain dump';

  return {
    type: 'capture',
    version: 1,
    fallback: `${title}: ${taskCount} and ${noteCount} ready to review.${proposal.question ? ` ${proposal.question}` : ''}`,
    data: {
      captureId,
      title,
      ...(proposal.question ? { question: proposal.question } : {}),
      tasks,
      notes,
    },
  };
}

registerTool(
  {
    name: 'brain_dump_extract',
    title: 'Sort a brain dump into tasks and notes',
    description:
      'Turns a free-form brain dump into a reviewable proposal of tasks and notes. Use when ' +
      'the user dumps several things at once and wants them sorted before anything is saved. ' +
      'Read-only: it never writes records. Show the proposal to the user, then call ' +
      'brain_dump_commit only after they approve or edit it.',
    inputSchema: BrainDumpExtractInputSchema,
    chatInputSchema: BrainDumpExtractInputSchema.pick({ text: true }),
    outputSchema: BrainDumpExtractOutputSchema,
    readOnly: true,
    scopes: ['task:read', 'notes:read'],
    resultCap: 20,
    block: brainDumpProposalBlock,
    guidance: {
      whenToUse:
        'The user gives a messy multi-item dump (voice-style, bullet-less, or mixed tasks and ' +
        'things to remember) and wants it separated into tasks and notes.',
      whenNotToUse:
        'Do not use for one clear task or note; call task_create or note_create directly.',
      produces: ['proposal.tasks', 'proposal.notes', 'proposal.question'],
    },
  },
  async (ownerUserId, input) =>
    extractBrainDumpForUser(ownerUserId, input, BRAIN_DUMP_EXTRACTION_PROMPT),
);

registerTool(
  {
    name: 'brain_dump_commit',
    title: 'Save an approved brain dump',
    description:
      'Saves the approved tasks and notes from a brain dump proposal. Only call after the user ' +
      'has seen the proposal and approved the exact items (including edits and exclusions). ' +
      'Pass the captureId returned by brain_dump_extract so the proposal is marked saved. ' +
      'Creates records, so the user confirms before anything is written.',
    inputSchema: BrainDumpCommitInputSchema,
    outputSchema: BrainDumpCommitOutputSchema,
    readOnly: false,
    scopes: ['task:write', 'notes:write'],
    resultCap: 20,
    destructive: false,
    idempotent: false,
    requiresConfirmation: true,
    guidance: {
      whenToUse:
        'The user has reviewed a brain dump proposal and asked to save it, with any edits or ' +
        'exclusions applied to the tasks and notes arguments.',
      whenNotToUse:
        'Do not use to create one task or note; use task_create or note_create. Do not call ' +
        'without first getting the user’s approval on the exact set of items.',
      produces: ['created task and note ids'],
    },
  },
  async (ownerUserId, input) => commitBrainDump(ownerUserId, input),
);
