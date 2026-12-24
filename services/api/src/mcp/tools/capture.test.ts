import { convertSchemaToJsonSchema } from '@hominem/ai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { BRAIN_DUMP_EXTRACTION_PROMPT } from '../../rpc/prompts';
import { callTool, getToolDefinition } from '../tool-registry';

const mocks = vi.hoisted(() => ({
  extractBrainDumpForUser: vi.fn(),
  commitBrainDump: vi.fn(),
}));

vi.mock('../../application/capture.service', () => ({
  extractBrainDumpForUser: mocks.extractBrainDumpForUser,
  commitBrainDump: mocks.commitBrainDump,
}));

import './capture';

const ownerUserId = 'a6000001-0000-4000-8000-000000000001';
const captureId = '00000000-0000-4000-8000-000000000010';

const proposal = {
  tasks: [
    {
      title: 'Call the dentist',
      description: 'Book a check-up',
      priority: 'high' as const,
    },
  ],
  notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
  question: 'Which Sam do you mean?',
};

function makeTaskRecord() {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    ownerUserId,
    title: 'Call the dentist',
    description: 'Book a check-up',
    parentTaskId: null,
    status: 'pending',
    priority: 'high',
    dueAt: null,
    durationMinutes: null,
    schedulingWindowStartAt: null,
    schedulingWindowEndAt: null,
    scheduledStartAt: null,
    scheduledEndAt: null,
    timeZone: null,
    location: null,
    completedAt: null,
    createdAt: '2026-12-24T17:00:00.000Z',
    updatedAt: '2026-12-24T17:00:00.000Z',
    deletedAt: null,
    artifactType: 'task' as const,
  };
}

describe('brain dump MCP tools', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.extractBrainDumpForUser.mockResolvedValue({ captureId, proposal });
    mocks.commitBrainDump.mockResolvedValue({
      tasks: [makeTaskRecord()],
      notes: [
        {
          id: '00000000-0000-4000-8000-000000000002',
          title: 'Parking',
          content: 'Level 3, bay 14',
          createdAt: '2026-12-24T17:00:00.000Z',
          updatedAt: '2026-12-24T17:00:00.000Z',
        },
      ],
    });
  });

  it('registers the extract tool as read-only and chat-limited to the dump text', () => {
    const definition = getToolDefinition('brain_dump_extract');
    expect(definition).toMatchObject({
      name: 'brain_dump_extract',
      readOnly: true,
      scopes: ['task:read', 'notes:read'],
      resultCap: 20,
    });
    expect(definition?.chatInputSchema).toBeDefined();
    const shown = z
      .object({ properties: z.record(z.string(), z.unknown()) })
      .parse(
        convertSchemaToJsonSchema(
          definition?.chatInputSchema ?? definition?.inputSchema ?? z.object({}),
        ),
      );
    expect(Object.keys(shown.properties)).toEqual(['text']);
  });

  it('registers commit as a confirmation-gated task and notes write', () => {
    expect(getToolDefinition('brain_dump_commit')).toMatchObject({
      name: 'brain_dump_commit',
      readOnly: false,
      requiresConfirmation: true,
      scopes: ['task:write', 'notes:write'],
      resultCap: 20,
    });
    expect(getToolDefinition('brain_dump_commit')?.standaloneWrite).toBeFalsy();
  });

  it('builds a capture card block from the extraction result', () => {
    const block = getToolDefinition('brain_dump_extract')?.block?.({ captureId, proposal });

    expect(block).toMatchObject({
      type: 'capture',
      version: 1,
      fallback: 'Brain dump: 1 task and 1 note ready to review. Which Sam do you mean?',
      data: {
        captureId,
        title: 'Brain dump',
        question: 'Which Sam do you mean?',
        tasks: [
          {
            id: 'task-1',
            title: 'Call the dentist',
            description: 'Book a check-up',
            priority: 'high',
          },
        ],
        notes: [{ id: 'note-1', title: 'Parking', content: 'Level 3, bay 14' }],
      },
    });
  });

  it('returns no capture card when the proposal is empty', () => {
    expect(
      getToolDefinition('brain_dump_extract')?.block?.({
        captureId,
        proposal: { tasks: [], notes: [] },
      }),
    ).toBeNull();
  });

  it('extracts a proposal through the shared service', async () => {
    const result = await callTool(ownerUserId, 'brain_dump_extract', {
      text: 'Call the dentist tomorrow and remember level 3',
      timezone: 'Europe/London',
    });

    expect(result.structuredContent).toEqual({ captureId, proposal });
    expect(mocks.extractBrainDumpForUser).toHaveBeenCalledWith(
      ownerUserId,
      {
        text: 'Call the dentist tomorrow and remember level 3',
        timezone: 'Europe/London',
      },
      BRAIN_DUMP_EXTRACTION_PROMPT,
    );
  });

  it('commits approved edits through the shared service', async () => {
    const input = {
      tasks: [{ title: 'Call the dentist', description: 'Book a check-up' }],
      notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
    };

    const result = await callTool(ownerUserId, 'brain_dump_commit', input);

    expect(mocks.commitBrainDump).toHaveBeenCalledWith(ownerUserId, input);
    expect(result.structuredContent).toMatchObject({
      tasks: [{ id: '00000000-0000-4000-8000-000000000001', title: 'Call the dentist' }],
      notes: [{ id: '00000000-0000-4000-8000-000000000002', title: 'Parking' }],
    });
  });

  it('rejects an empty commit input before calling the service', async () => {
    await expect(
      callTool(ownerUserId, 'brain_dump_commit', { tasks: [], notes: [] }),
    ).rejects.toThrow();
    expect(mocks.commitBrainDump).not.toHaveBeenCalled();
  });
});
