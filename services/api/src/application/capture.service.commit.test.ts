import { CaptureProposalRepository } from '@hominem/db/capture';
import { db, pool } from '@hominem/db/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hominem/queues', () => ({ embeddingQueue: { add: async () => undefined } }));

import { commitBrainDump, getCaptureProposal } from './capture.service';

const userId = 'd4000001-0000-4000-8000-000000000001';

beforeAll(async () => {
  await pool.query(`DELETE FROM "user" WHERE id = $1`, [userId]);
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, $4)`,
    [userId, 'Capture Test User', `${userId}@test.hominem.dev`, true],
  );
});

beforeEach(async () => {
  await db.deleteFrom('app.captureProposals').where('ownerUserid', '=', userId).execute();
  await db.deleteFrom('app.notes').where('ownerUserid', '=', userId).execute();
  await db.deleteFrom('app.tasks').where('ownerUserid', '=', userId).execute();
});

afterAll(async () => {
  await pool.query(`DELETE FROM "user" WHERE id = $1`, [userId]);
});

describe('commitBrainDump', () => {
  it('creates edited tasks and notes for the owner', async () => {
    const result = await commitBrainDump(userId, {
      tasks: [
        {
          title: 'Call the dentist',
          description: 'Book a check-up',
          priority: 'high',
          dueAt: '2026-12-25T20:00:00.000Z',
        },
      ],
      notes: [
        { title: 'Parking', content: 'Level 3, bay 14' },
        { content: 'The spare key is with Sam.' },
      ],
    });

    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toMatchObject({
      title: 'Call the dentist',
      description: 'Book a check-up',
      priority: 'high',
      dueAt: '2026-12-25T20:00:00.000Z',
      ownerUserId: userId,
      parentTaskId: null,
    });
    expect(result.notes).toHaveLength(2);
    expect(result.notes.map((note) => note.title)).toEqual(['Parking', null]);

    const taskRows = await db
      .selectFrom('app.tasks')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .execute();
    expect(taskRows).toHaveLength(1);
    expect(taskRows[0]).toMatchObject({ title: 'Call the dentist', ownerUserid: userId });

    const noteRows = await db
      .selectFrom('app.notes')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .execute();
    expect(noteRows).toHaveLength(2);
    expect(noteRows.every((note) => note.kind === 'note')).toBe(true);
  });

  it('marks a capture saved and returns the stored result idempotently', async () => {
    const draft = await CaptureProposalRepository.create(db, {
      ownerId: userId,
      proposal: { tasks: [{ title: 'Call the dentist' }], notes: [] },
    });
    const input = {
      captureId: draft.id,
      tasks: [{ title: 'Call the dentist' }],
      notes: [{ content: 'Level 3, bay 14' }],
    };

    const first = await commitBrainDump(userId, input);
    expect(first.tasks).toHaveLength(1);
    expect(first.notes).toHaveLength(1);

    const state = await getCaptureProposal(userId, draft.id);
    expect(state).toMatchObject({
      captureId: draft.id,
      status: 'saved',
      result: {
        tasks: [{ title: 'Call the dentist' }],
        notes: [{ content: 'Level 3, bay 14' }],
      },
    });

    const retry = await commitBrainDump(userId, input);
    expect(retry.tasks.map((task) => task.id)).toEqual(first.tasks.map((task) => task.id));
    expect(retry.notes.map((note) => note.id)).toEqual(first.notes.map((note) => note.id));

    const taskRows = await db
      .selectFrom('app.tasks')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .execute();
    expect(taskRows).toHaveLength(1);
  });
});
