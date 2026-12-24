import { createStructuredChatCompletion } from '@hominem/ai';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeAIUsageMetrics } from '../testkit/fixtures/time-block';
import {
  extractBrainDump,
  extractBrainDumpForUser,
  parseBrainDumpExtractionOutput,
} from './capture.service';

const mocks = vi.hoisted(() => ({
  assertAIUsageAllowed: vi.fn(),
  recordAIUsageEvent: vi.fn(),
  startAIUsageTimer: vi.fn(() => () => 42),
  loggerError: vi.fn(),
  createProposal: vi.fn(),
}));

vi.mock('@hominem/db/capture', () => ({
  CaptureProposalRepository: { create: mocks.createProposal },
}));

vi.mock('@hominem/ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/ai')>()),
  createStructuredChatCompletion: vi.fn(),
}));

vi.mock('./ai-usage.service', () => ({
  assertAIUsageAllowed: mocks.assertAIUsageAllowed,
  recordAIUsageEvent: mocks.recordAIUsageEvent,
  startAIUsageTimer: mocks.startAIUsageTimer,
}));

vi.mock('@hominem/telemetry', () => ({
  logger: { error: mocks.loggerError, warn: vi.fn(), info: vi.fn() },
}));

describe('parseBrainDumpExtractionOutput', () => {
  it('normalizes task dates, filters blanks, and keeps notes and a question', () => {
    expect(
      parseBrainDumpExtractionOutput(
        {
          tasks: [
            {
              title: '  Call the dentist  ',
              description: '  Book the first check-up  ',
              priority: 'high',
              dueAt: '2026-12-25',
            },
            { title: null, description: 'Nothing to name' },
            { title: 'Read the lease', dueAt: 'not-a-date' },
          ],
          notes: [
            { title: '  Parking  ', content: '  Level 3, bay 14  ' },
            { title: null, content: '   ' },
          ],
          question: '  Which Sam do you mean?  ',
        },
        'America/Los_Angeles',
      ),
    ).toEqual({
      proposal: {
        tasks: [
          {
            title: 'Call the dentist',
            description: 'Book the first check-up',
            priority: 'high',
            dueAt: '2026-12-25T20:00:00.000Z',
          },
          { title: 'Read the lease' },
        ],
        notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
        question: 'Which Sam do you mean?',
      },
    });
  });

  it('returns empty arrays when the model finds nothing to keep', () => {
    expect(parseBrainDumpExtractionOutput({}, 'Europe/London')).toEqual({
      proposal: { tasks: [], notes: [] },
    });
  });

  it('leaves explicit clock times unchanged', () => {
    expect(
      parseBrainDumpExtractionOutput(
        {
          tasks: [{ title: 'Call Alex', dueAt: '2026-12-25T15:30:00-05:00' }],
        },
        'America/New_York',
      ),
    ).toEqual({
      proposal: {
        tasks: [{ title: 'Call Alex', dueAt: '2026-12-25T15:30:00-05:00' }],
        notes: [],
      },
    });
  });
});

describe('extractBrainDumpForUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertAIUsageAllowed.mockResolvedValue(undefined);
    mocks.recordAIUsageEvent.mockResolvedValue(undefined);
    mocks.startAIUsageTimer.mockReturnValue(() => 42);
    mocks.createProposal.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000010',
      status: 'draft',
    });
  });

  it('enforces the AI allowance, records usage, stores the draft, and returns the proposal', async () => {
    const usage = makeAIUsageMetrics();
    vi.mocked(createStructuredChatCompletion).mockResolvedValue({
      output: { tasks: [{ title: 'Call the dentist' }], notes: [] },
      usage,
    });

    const result = await extractBrainDumpForUser(
      'user-1',
      { text: 'Call the dentist', timezone: 'Europe/London' },
      'system prompt',
    );

    expect(result).toEqual({
      captureId: '00000000-0000-4000-8000-000000000010',
      proposal: { tasks: [{ title: 'Call the dentist' }], notes: [] },
    });
    expect(mocks.assertAIUsageAllowed).toHaveBeenCalledWith('user-1');
    expect(mocks.createProposal).toHaveBeenCalledWith(expect.anything(), {
      ownerId: 'user-1',
      proposal: { tasks: [{ title: 'Call the dentist' }], notes: [] },
    });
    expect(mocks.recordAIUsageEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: expect.any(String),
        userId: 'user-1',
        feature: 'task_extract',
        operation: 'structured_output',
        metadata: { kind: 'brain_dump' },
        usage,
        status: 'succeeded',
        durationMs: 42,
      }),
    );
  });

  it('records failed usage and rethrows when extraction fails', async () => {
    const error = new Error('provider unavailable');
    vi.mocked(createStructuredChatCompletion).mockRejectedValue(error);

    await expect(
      extractBrainDumpForUser('user-1', { text: 'Call the dentist' }, 'system prompt'),
    ).rejects.toThrow('provider unavailable');

    expect(mocks.recordAIUsageEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        feature: 'task_extract',
        operation: 'structured_output',
        metadata: { kind: 'brain_dump' },
        status: 'failed',
        error: expect.objectContaining({ message: 'provider unavailable' }),
        durationMs: 42,
      }),
    );
    expect(mocks.loggerError).toHaveBeenCalledWith(
      'ai_brain_dump_extract_failed',
      expect.objectContaining({ operation: 'ai.brain_dump_extract' }),
    );
  });

  it('does not call the model or record usage when the allowance refuses the request', async () => {
    const error = new Error('Monthly AI token allowance reached');
    mocks.assertAIUsageAllowed.mockRejectedValue(error);

    await expect(
      extractBrainDumpForUser('user-1', { text: 'Call the dentist' }, 'system prompt'),
    ).rejects.toThrow('Monthly AI token allowance reached');

    expect(createStructuredChatCompletion).not.toHaveBeenCalled();
    expect(mocks.recordAIUsageEvent).not.toHaveBeenCalled();
  });
});

describe('extractBrainDump', () => {
  it('sends the prompt, local reference time, and dump to structured output', async () => {
    const usage = makeAIUsageMetrics();
    vi.mocked(createStructuredChatCompletion).mockResolvedValue({
      output: {
        tasks: [{ title: 'Call the dentist', dueAt: '2026-12-25' }],
        notes: [],
      },
      usage,
    });

    const result = await extractBrainDump(
      {
        text: 'Call the dentist tomorrow',
        referenceDate: '2026-12-24T16:00:00.000Z',
        timezone: 'America/Los_Angeles',
      },
      'system prompt',
    );

    expect(result).toEqual({
      proposal: {
        tasks: [{ title: 'Call the dentist', dueAt: '2026-12-25T20:00:00.000Z' }],
        notes: [],
      },
      usage,
    });

    const [request, clientOptions] =
      vi.mocked(createStructuredChatCompletion).mock.calls.at(-1) ?? [];
    expect(request).toMatchObject({
      schemaName: 'brain_dump_extraction',
      messages: [
        { role: 'system', content: 'system prompt' },
        {
          role: 'user',
          content:
            'Reference date/time: 2026-12-24T08:00:00-08:00 (Thursday, timezone America/Los_Angeles)\n\nCall the dentist tomorrow',
        },
      ],
    });
    expect(clientOptions).toMatchObject({ timezone: 'America/Los_Angeles' });
  });
});
