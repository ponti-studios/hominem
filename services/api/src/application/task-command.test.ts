import { pool } from '@hominem/db/core';
import { NotFoundError } from '@hominem/db/errors';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import type { TaskCommandContext, TaskCommandOutput, TaskOperation } from './task-command.prompt';
import { applyTaskSteps, runTaskCommand } from './task-command.service';
import { createTask, getTaskDetail, listTasks } from './task.service';

const userId = 'd4430000-0000-4000-8000-000000000001';
const otherUserId = 'd4430000-0000-4000-8000-000000000002';
const timezone = 'America/Los_Angeles';
const now = new Date('2026-12-06T18:00:00.000Z');

beforeEach(async () => {
  for (const id of [userId, otherUserId]) {
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [id]);
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, $4)`,
      [id, 'Task Command Test User', `${id}@test.hominem.dev`, true],
    );
  }
});

afterAll(async () => {
  for (const id of [userId, otherUserId]) {
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [id]);
  }
});

function operation(patch: Partial<TaskOperation> & Pick<TaskOperation, 'action'>): TaskOperation {
  return {
    ref: null,
    title: null,
    description: null,
    priority: null,
    due_date: null,
    due_time: null,
    scheduled_date: null,
    scheduled_time: null,
    duration_minutes: null,
    location: null,
    clear: null,
    ...patch,
  };
}

/** Stands in for the model: finds refs by title so tests don't depend on list order. */
function answering(
  answer: (ref: (title: string) => string) => Partial<TaskCommandOutput>,
  seen: TaskCommandContext[] = [],
) {
  return async (context: TaskCommandContext) => {
    seen.push(context);
    const ref = (title: string) => context.tasks.find((task) => task.title === title)!.ref;
    return {
      output: {
        kind: 'change' as const,
        operations: [],
        matches: [],
        reply: 'Ok.',
        ...answer(ref),
      },
      usage: null,
    };
  };
}

function run(
  ask: ReturnType<typeof answering>,
  input: { text?: string; taskId?: string; chosenTaskId?: string } = {},
  user = userId,
) {
  return runTaskCommand(user, { text: 'do it', timezone, ...input }, now, ask);
}

const add = (title: string, extra = {}) =>
  createTask(userId, { title, artifactType: 'task', ...extra });

describe('runTaskCommand', () => {
  it('creates a task with a local due date and can undo it', async () => {
    const { result } = await run(
      answering(() => ({
        operations: [operation({ action: 'create', title: 'Buy stamps', due_date: '2026-12-07' })],
      })),
    );

    expect(result.status).toBe('done');
    // Midnight in Los Angeles.
    expect(result.changes[0]!.task.dueAt).toBe('2026-12-07T08:00:00.000Z');
    const redo = await applyTaskSteps(userId, [result.changes[0]!.undo]);
    expect(await listTasks(userId)).toHaveLength(0);
    await applyTaskSteps(userId, redo);
    expect(await listTasks(userId)).toHaveLength(1);
  });

  it('moves a due date, keeps the time, and restores it on undo', async () => {
    const task = await add('Call Mum', { dueAt: '2026-12-08T03:00:00.000Z' });
    const { result } = await run(
      answering((ref) => ({
        operations: [
          operation({ action: 'update', ref: ref('Call Mum'), due_date: '2026-12-11' }),
          operation({ action: 'update', ref: ref('Call Mum'), priority: 'high' }),
        ],
      })),
    );

    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]!.task).toMatchObject({
      dueAt: '2026-12-12T03:00:00.000Z',
      priority: 'high',
    });
    await applyTaskSteps(userId, [result.changes[0]!.undo]);
    expect((await getTaskDetail(userId, task.id)).task).toMatchObject({
      dueAt: task.dueAt,
      priority: task.priority,
    });
  });

  it('schedules a slot and keeps its length when it moves', async () => {
    await add('Book flights', {
      scheduledStartAt: '2026-12-08T22:00:00.000Z',
      scheduledEndAt: '2026-12-08T22:45:00.000Z',
    });
    const { result } = await run(
      answering((ref) => ({
        operations: [
          operation({ action: 'update', ref: ref('Book flights'), scheduled_date: '2026-12-10' }),
        ],
      })),
    );

    expect(result.changes[0]!.task).toMatchObject({
      scheduledStartAt: '2026-12-10T22:00:00.000Z',
      scheduledEndAt: '2026-12-10T22:45:00.000Z',
    });
  });

  it('holds a delete until it is confirmed, then restores the task and its sub-tasks', async () => {
    const parent = await add('Plan the trip');
    await add('Check passport', { parentTaskId: parent.id });
    const { result } = await run(
      answering((ref) => ({
        operations: [operation({ action: 'delete', ref: ref('Plan the trip') })],
      })),
    );

    expect(result.deletes).toEqual([{ id: parent.id, title: 'Plan the trip', subtaskCount: 1 }]);
    expect(result.changes).toEqual([]);
    expect(await listTasks(userId)).toHaveLength(1);

    const undo = await applyTaskSteps(userId, [{ type: 'delete', id: parent.id }]);
    expect(await listTasks(userId)).toHaveLength(0);
    await applyTaskSteps(userId, undo);
    expect((await getTaskDetail(userId, parent.id)).children).toHaveLength(1);
  });

  it('deletes a sub-task along with its parent when both are named', async () => {
    const parent = await add('Plan the trip');
    await add('Check passport', { parentTaskId: parent.id });
    const { result } = await run(
      answering((ref) => ({
        operations: [
          operation({ action: 'delete', ref: ref('Plan the trip') }),
          operation({ action: 'delete', ref: ref('Check passport') }),
        ],
      })),
    );

    expect(result.deletes.map((task) => task.id)).toEqual([parent.id]);
    const undo = await applyTaskSteps(
      userId,
      result.deletes.map((task) => ({ type: 'delete', id: task.id })),
    );
    await applyTaskSteps(userId, undo);
    expect((await getTaskDetail(userId, parent.id)).children).toHaveLength(1);
  });

  it('asks which task, then only shows the chosen one as chosen', async () => {
    const mum = await add('Call Mum');
    await add('Call the landlord');
    const { result } = await run(
      answering((ref) => ({
        kind: 'clarify',
        matches: [ref('Call Mum'), ref('Call the landlord')],
        reply: 'Which call?',
      })),
    );
    expect(result.choices).toHaveLength(2);
    expect(result.changes).toEqual([]);

    const seen: TaskCommandContext[] = [];
    await run(
      answering(
        (ref) => ({ operations: [operation({ action: 'complete', ref: ref('Call Mum') })] }),
        seen,
      ),
      { chosenTaskId: mum.id },
    );
    expect(seen[0]!.chosenRef).toBe(seen[0]!.tasks.find((task) => task.title === 'Call Mum')!.ref);
    expect((await getTaskDetail(userId, mum.id)).task?.status).toBe('completed');
  });

  it('adds a sub-task from a task screen', async () => {
    const parent = await add('Plan the trip');
    const { result } = await run(
      answering(() => ({ operations: [operation({ action: 'create', title: 'Check passport' })] })),
      { taskId: parent.id },
    );
    expect(result.changes[0]!.task.parentTaskId).toBe(parent.id);
  });

  it('applies nothing when any operation names a task that is not there', async () => {
    const { result } = await run(
      answering(() => ({
        operations: [
          operation({ action: 'create', title: 'Buy stamps' }),
          operation({ action: 'complete', ref: 't99' }),
        ],
      })),
    );
    expect(result.status).toBe('unsupported');
    expect(await listTasks(userId)).toHaveLength(0);
  });

  it('never shows or touches another person’s tasks', async () => {
    const mine = await add('Private');
    const seen: TaskCommandContext[] = [];
    await run(
      answering(() => ({ kind: 'find' }), seen),
      {},
      otherUserId,
    );
    expect(seen[0]!.tasks).toEqual([]);
    await expect(
      run(
        answering(() => ({})),
        { taskId: mine.id },
        otherUserId,
      ),
    ).rejects.toThrow(NotFoundError);
    await expect(applyTaskSteps(otherUserId, [{ type: 'delete', id: mine.id }])).rejects.toThrow(
      NotFoundError,
    );
  });
});
