import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRpcUser } from '../../testkit/fixtures/time-block';
import { createRpcTestApp, postJson } from '../../testkit/rpc-test-app';
import { ForbiddenError } from '../errors';
import { BRAIN_DUMP_EXTRACTION_PROMPT } from '../prompts';

const mocks = vi.hoisted(() => ({
  extractBrainDumpForUser: vi.fn(),
  commitBrainDump: vi.fn(),
  getCaptureProposal: vi.fn(),
  redisIncr: vi.fn().mockResolvedValue(1),
  redisExpire: vi.fn().mockResolvedValue(1),
}));

vi.mock('../../application/capture.service', () => ({
  extractBrainDumpForUser: mocks.extractBrainDumpForUser,
  commitBrainDump: mocks.commitBrainDump,
  getCaptureProposal: mocks.getCaptureProposal,
}));

vi.mock('@hominem/services/redis', () => ({
  redis: {
    incr: mocks.redisIncr,
    expire: mocks.redisExpire,
  },
}));

import { captureRoutes } from './capture';

const testUser = makeRpcUser();
const captureId = '00000000-0000-4000-8000-000000000010';
const proposal = {
  tasks: [{ title: 'Call the dentist', description: 'Book a check-up', priority: 'high' as const }],
  notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
};

function createApp(authenticated = true) {
  return createRpcTestApp(captureRoutes, {
    authenticated,
    path: '/api/capture',
    user: testUser,
  });
}

describe('brain dump capture routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redisIncr.mockResolvedValue(1);
    mocks.redisExpire.mockResolvedValue(1);
    mocks.extractBrainDumpForUser.mockResolvedValue({ captureId, proposal });
    mocks.commitBrainDump.mockResolvedValue({ tasks: [], notes: [] });
    mocks.getCaptureProposal.mockResolvedValue({
      captureId,
      status: 'draft',
      proposal,
      result: null,
    });
  });

  it('requires authentication', async () => {
    const response = await postJson(createApp(false), '/api/capture/extract', {
      text: 'Call the dentist',
    });

    expect(response.status).toBe(401);
    expect(mocks.extractBrainDumpForUser).not.toHaveBeenCalled();
  });

  it('rejects an empty dump without calling the service', async () => {
    const response = await postJson(createApp(), '/api/capture/extract', { text: '   ' });

    expect(response.status).toBe(400);
    expect(mocks.extractBrainDumpForUser).not.toHaveBeenCalled();
  });

  it('forwards the dump and returns the proposal', async () => {
    const response = await postJson(createApp(), '/api/capture/extract', {
      text: 'Call the dentist tomorrow and remember I parked on level 3',
      referenceDate: '2026-12-24T16:00:00-08:00',
      timezone: 'America/Los_Angeles',
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ captureId, proposal });
    expect(mocks.extractBrainDumpForUser).toHaveBeenCalledWith(
      testUser.id,
      {
        text: 'Call the dentist tomorrow and remember I parked on level 3',
        referenceDate: '2026-12-24T16:00:00-08:00',
        timezone: 'America/Los_Angeles',
      },
      BRAIN_DUMP_EXTRACTION_PROMPT,
    );
  });

  it('leaves omitted reference fields for the service to default', async () => {
    const response = await postJson(createApp(), '/api/capture/extract', {
      text: 'Call the dentist',
    });

    expect(response.status).toBe(200);
    expect(mocks.extractBrainDumpForUser).toHaveBeenCalledWith(
      testUser.id,
      { text: 'Call the dentist' },
      BRAIN_DUMP_EXTRACTION_PROMPT,
    );
  });

  it('returns a generic failure for provider errors', async () => {
    mocks.extractBrainDumpForUser.mockRejectedValue(new Error('provider unavailable'));

    const response = await postJson(createApp(), '/api/capture/extract', {
      text: 'Call the dentist',
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: 'Brain dump extraction failed',
      failureType: 'ai.brain_dump_extract.failed',
    });
  });

  it('keeps an AI allowance refusal as a 403', async () => {
    mocks.extractBrainDumpForUser.mockRejectedValue(
      new ForbiddenError('Monthly AI token allowance reached'),
    );

    const response = await postJson(createApp(), '/api/capture/extract', {
      text: 'Call the dentist',
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Monthly AI token allowance reached',
    });
  });

  it('rejects a commit with nothing selected', async () => {
    const response = await postJson(createApp(), '/api/capture/commit', { tasks: [], notes: [] });

    expect(response.status).toBe(400);
    expect(mocks.commitBrainDump).not.toHaveBeenCalled();
  });

  it('commits approved tasks and notes', async () => {
    const input = {
      captureId,
      tasks: [{ title: 'Call the dentist', description: 'Book a check-up' }],
      notes: [{ content: 'Level 3, bay 14' }],
    };
    const saved = {
      tasks: [{ id: '00000000-0000-4000-8000-000000000001', title: 'Call the dentist' }],
      notes: [
        { id: '00000000-0000-4000-8000-000000000002', title: null, content: 'Level 3, bay 14' },
      ],
    };
    mocks.commitBrainDump.mockResolvedValue(saved);

    const response = await postJson(createApp(), '/api/capture/commit', input);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(saved);
    expect(mocks.commitBrainDump).toHaveBeenCalledWith(testUser.id, input);
  });

  it('returns the saved state for a capture', async () => {
    const saved = {
      captureId,
      status: 'saved',
      proposal,
      result: {
        tasks: [],
        notes: [
          {
            id: '00000000-0000-4000-8000-000000000002',
            title: null,
            content: 'Level 3, bay 14',
            createdAt: '2026-12-24T17:00:00.000Z',
            updatedAt: '2026-12-24T17:00:00.000Z',
          },
        ],
      },
    };
    mocks.getCaptureProposal.mockResolvedValue(saved);

    const response = await createApp().request(`/api/capture/${captureId}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(saved);
    expect(mocks.getCaptureProposal).toHaveBeenCalledWith(testUser.id, captureId);
  });

  it('returns 404 for a missing capture', async () => {
    mocks.getCaptureProposal.mockResolvedValue(null);

    const response = await createApp().request(`/api/capture/${captureId}`);

    expect(response.status).toBe(404);
  });

  it('rejects a malformed capture id', async () => {
    const response = await createApp().request('/api/capture/nope');

    expect(response.status).toBe(400);
    expect(mocks.getCaptureProposal).not.toHaveBeenCalled();
  });
});
