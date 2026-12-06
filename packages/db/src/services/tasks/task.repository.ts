import { sql, type Selectable } from 'kysely';

import { NotFoundError, ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppTasks } from '../../types/database';

type TaskRow = Selectable<AppTasks>;

export interface TaskParticipantRecord {
  personId: string;
  displayName: string;
  email: string | null;
}

export interface TaskRecord {
  id: string;
  ownerUserId: string;
  title: string;
  description: string | null;
  parentTaskId: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  durationMinutes: number | null;
  schedulingWindowStartAt: string | null;
  schedulingWindowEndAt: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  timeZone: string | null;
  location: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Set once the task is deleted; deleted rows only appear in `listChangesSince`.
  deletedAt: string | null;
  artifactType: 'task' | 'task_list';
}

export interface CreateTaskInput {
  // Client-generated id so an offline device can create the task and retry the
  // write safely: replaying the same id returns the existing row.
  id?: string;
  userId: string;
  title: string;
  description?: string | null;
  artifactType: 'task' | 'task_list';
  parentTaskId?: string | null;
  priority?: string;
  dueAt?: string | null;
  durationMinutes?: number | null;
  schedulingWindowStartAt?: string | null;
  schedulingWindowEndAt?: string | null;
  scheduledStartAt?: string | null;
  scheduledEndAt?: string | null;
  timeZone?: string | null;
  location?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  priority?: string;
  dueAt?: string | null;
  durationMinutes?: number | null;
  schedulingWindowStartAt?: string | null;
  schedulingWindowEndAt?: string | null;
  scheduledStartAt?: string | null;
  scheduledEndAt?: string | null;
  timeZone?: string | null;
  location?: string | null;
}

export interface CreateTaskBatchInput {
  userId: string;
  parentTitle: string;
  tasks: {
    title: string;
    description?: string | null;
    priority?: string;
    dueAt?: string | null;
  }[];
}

export interface TaskBatchRecord {
  parent: TaskRecord;
  tasks: TaskRecord[];
}

export interface TaskListRecord extends TaskRecord {
  childCount: number;
}

function toTaskRecord(row: TaskRow, artifactType: 'task' | 'task_list'): TaskRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserid,
    title: row.title,
    description: row.description ?? null,
    parentTaskId: row.parentTaskId,
    status: row.status,
    priority: row.priority,
    dueAt: row.dueAt ? new Date(row.dueAt).toISOString() : null,
    durationMinutes: row.durationMinutes,
    schedulingWindowStartAt: row.schedulingWindowStartAt
      ? new Date(row.schedulingWindowStartAt).toISOString()
      : null,
    schedulingWindowEndAt: row.schedulingWindowEndAt
      ? new Date(row.schedulingWindowEndAt).toISOString()
      : null,
    scheduledStartAt: row.scheduledStartAt ? new Date(row.scheduledStartAt).toISOString() : null,
    scheduledEndAt: row.scheduledEndAt ? new Date(row.scheduledEndAt).toISOString() : null,
    timeZone: row.timeZone,
    location: row.location,
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    createdAt: new Date(row.createdat).toISOString(),
    updatedAt: new Date(row.updatedat).toISOString(),
    deletedAt: row.deletedAt ? new Date(row.deletedAt).toISOString() : null,
    artifactType,
  };
}

export const TaskRepository = {
  async listParticipants(
    handle: DbHandle,
    input: { taskId: string; userId: string },
  ): Promise<TaskParticipantRecord[]> {
    const rows = await handle
      .selectFrom('app.taskParticipants as participant')
      .innerJoin('app.tasks as task', 'task.id', 'participant.taskId')
      .innerJoin('app.people as person', 'person.id', 'participant.personId')
      .select([
        'participant.personId as personId',
        'person.displayName as displayName',
        (expressionBuilder) =>
          expressionBuilder
            .selectFrom('app.personContactMethods as email')
            .select('email.value')
            .whereRef('email.personId', '=', 'participant.personId')
            .where('email.kind', '=', 'email')
            .orderBy('email.isPrimary', 'desc')
            .orderBy('email.createdat', 'asc')
            .limit(1)
            .as('email'),
      ])
      .where('participant.taskId', '=', input.taskId)
      .where('task.ownerUserid', '=', input.userId)
      .where('task.deletedAt', 'is', null)
      .orderBy('participant.createdat', 'asc')
      // replaceParticipants is the only writer and caps a task at 20 (CreateTaskSchema /
      // UpdateTaskSchema), so this is a defensive ceiling, not an active page boundary.
      .limit(20)
      .execute();

    return rows.map((row) => ({
      personId: row.personId,
      displayName: row.displayName ?? 'Unknown person',
      email: row.email ?? null,
    }));
  },

  async replaceParticipants(
    handle: DbHandle,
    input: { taskId: string; userId: string; participants: string[] },
  ): Promise<TaskParticipantRecord[]> {
    const task = await TaskRepository.getOwned(handle, input.taskId, input.userId);
    if (!task) {
      throw new NotFoundError('Task', { taskId: input.taskId });
    }

    const personIds = [...new Set(input.participants)];
    // An empty list means "no participants": `id IN ()` is invalid SQL, and there is
    // nothing to verify, so only look people up when there are some.
    if (personIds.length > 0) {
      const ownedPeople = await handle
        .selectFrom('app.people')
        .select('id')
        .where('ownerUserid', '=', input.userId)
        .where('id', 'in', personIds)
        .execute();
      if (ownedPeople.length !== personIds.length) {
        throw new NotFoundError('Person');
      }
    }

    await handle.deleteFrom('app.taskParticipants').where('taskId', '=', input.taskId).execute();

    if (personIds.length > 0) {
      await handle
        .insertInto('app.taskParticipants')
        .values(personIds.map((personId) => ({ taskId: input.taskId, personId })))
        .execute();
    }

    return TaskRepository.listParticipants(handle, { taskId: input.taskId, userId: input.userId });
  },

  async create(handle: DbHandle, input: CreateTaskInput): Promise<TaskRecord> {
    if (input.id) {
      const existing = await handle
        .selectFrom('app.tasks')
        .selectAll()
        .where('id', '=', input.id)
        .executeTakeFirst();
      if (existing) {
        // Another user's id is indistinguishable from a bad id.
        if (existing.ownerUserid !== input.userId) {
          throw new ValidationError('Task id is already in use');
        }
        return toTaskRecord(existing, input.artifactType);
      }
    }

    const task = await handle
      .insertInto('app.tasks')
      .values({
        ...(input.id ? { id: input.id } : {}),
        ownerUserid: input.userId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        parentTaskId: input.parentTaskId ?? null,
        primarySpaceId: null,
        ...(input.priority ? { priority: input.priority } : {}),
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        durationMinutes: input.durationMinutes ?? null,
        schedulingWindowStartAt: input.schedulingWindowStartAt
          ? new Date(input.schedulingWindowStartAt)
          : null,
        schedulingWindowEndAt: input.schedulingWindowEndAt
          ? new Date(input.schedulingWindowEndAt)
          : null,
        scheduledStartAt: input.scheduledStartAt ? new Date(input.scheduledStartAt) : null,
        scheduledEndAt: input.scheduledEndAt ? new Date(input.scheduledEndAt) : null,
        timeZone: input.timeZone?.trim() || null,
        location: input.location?.trim() || null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return toTaskRecord(task, input.artifactType);
  },

  // Creates a parent task_list row plus one child task row per item. Wrap
  // this in runInTransaction so the whole group commits atomically.
  async createBatch(handle: DbHandle, input: CreateTaskBatchInput): Promise<TaskBatchRecord> {
    const parent = await TaskRepository.create(handle, {
      userId: input.userId,
      title: input.parentTitle,
      artifactType: 'task_list',
    });

    const tasks: TaskRecord[] = [];
    for (const item of input.tasks) {
      const task = await TaskRepository.create(handle, {
        userId: input.userId,
        title: item.title,
        description: item.description,
        artifactType: 'task',
        parentTaskId: parent.id,
        priority: item.priority,
        dueAt: item.dueAt,
      });
      tasks.push(task);
    }

    return { parent, tasks };
  },

  // Top-level tasks owned by the user (standalone tasks + task-list
  // parents). A row counts as a task_list once it has at least one child.
  async list(
    handle: DbHandle,
    input: {
      userId: string;
      limit?: number;
      status?: string;
      priority?: string;
      dueBefore?: string;
      dueAfter?: string;
      query?: string;
      includeSubtasks?: boolean;
    },
  ): Promise<TaskListRecord[]> {
    let q = handle
      .selectFrom('app.tasks as t')
      .selectAll('t')
      .select((eb) =>
        eb
          .selectFrom('app.tasks as c')
          .select((ceb) => ceb.fn.countAll().as('count'))
          .whereRef('c.parentTaskId', '=', 't.id')
          .where('c.deletedAt', 'is', null)
          .as('childCount'),
      )
      .where('t.ownerUserid', '=', input.userId)
      .where('t.deletedAt', 'is', null);

    if (!input.includeSubtasks) q = q.where('t.parentTaskId', 'is', null);

    if (input.status) q = q.where('t.status', '=', input.status);
    if (input.priority) q = q.where('t.priority', '=', input.priority);
    if (input.dueBefore) q = q.where('t.dueAt', '<', new Date(input.dueBefore).toISOString());
    if (input.dueAfter) q = q.where('t.dueAt', '>', new Date(input.dueAfter).toISOString());
    if (input.query) q = q.where('t.title', 'ilike', `%${input.query}%`);

    const rows = await q
      .orderBy('t.updatedat', 'desc')
      .limit(input.limit ?? 100)
      .execute();

    return rows.map((row) => {
      const childCount = Number(row.childCount ?? 0);
      return {
        ...toTaskRecord(row, childCount > 0 ? 'task_list' : 'task'),
        childCount,
      };
    });
  },

  async listChildren(
    handle: DbHandle,
    input: { parentId: string; userId: string },
  ): Promise<TaskRecord[]> {
    const rows = await handle
      .selectFrom('app.tasks')
      .selectAll()
      .where('parentTaskId', '=', input.parentId)
      .where('ownerUserid', '=', input.userId)
      .where('deletedAt', 'is', null)
      .orderBy('createdat', 'asc')
      .limit(200)
      .execute();

    return rows.map((row) => toTaskRecord(row, 'task'));
  },

  async getOwned(handle: DbHandle, id: string, userId: string): Promise<TaskRow | null> {
    const row = await handle
      .selectFrom('app.tasks')
      .selectAll()
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();

    return row ?? null;
  },

  async load(handle: DbHandle, id: string, userId: string): Promise<TaskRecord> {
    const row = await TaskRepository.getOwned(handle, id, userId);
    if (!row) {
      throw new NotFoundError('Task', { taskId: id });
    }

    const children = await TaskRepository.listChildren(handle, { parentId: id, userId });
    return toTaskRecord(row, children.length > 0 ? 'task_list' : 'task');
  },

  async setCompleted(
    handle: DbHandle,
    id: string,
    userId: string,
    completed: boolean,
  ): Promise<TaskRecord> {
    const row = await handle
      .updateTable('app.tasks')
      .set({
        status: completed ? 'completed' : 'pending',
        completedAt: completed ? new Date() : null,
      })
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .where('deletedAt', 'is', null)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundError('Task', { taskId: id });
    }

    const children = await TaskRepository.listChildren(handle, { parentId: id, userId });
    return toTaskRecord(row, children.length > 0 ? 'task_list' : 'task');
  },

  async update(
    handle: DbHandle,
    id: string,
    userId: string,
    patch: UpdateTaskInput,
  ): Promise<TaskRecord> {
    const row = await handle
      .updateTable('app.tasks')
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description?.trim() || null }
          : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.dueAt !== undefined ? { dueAt: patch.dueAt ? new Date(patch.dueAt) : null } : {}),
        ...(patch.durationMinutes !== undefined ? { durationMinutes: patch.durationMinutes } : {}),
        ...(patch.schedulingWindowStartAt !== undefined
          ? {
              schedulingWindowStartAt: patch.schedulingWindowStartAt
                ? new Date(patch.schedulingWindowStartAt)
                : null,
            }
          : {}),
        ...(patch.schedulingWindowEndAt !== undefined
          ? {
              schedulingWindowEndAt: patch.schedulingWindowEndAt
                ? new Date(patch.schedulingWindowEndAt)
                : null,
            }
          : {}),
        ...(patch.scheduledStartAt !== undefined
          ? { scheduledStartAt: patch.scheduledStartAt ? new Date(patch.scheduledStartAt) : null }
          : {}),
        ...(patch.scheduledEndAt !== undefined
          ? { scheduledEndAt: patch.scheduledEndAt ? new Date(patch.scheduledEndAt) : null }
          : {}),
        ...(patch.timeZone !== undefined ? { timeZone: patch.timeZone?.trim() || null } : {}),
        ...(patch.location !== undefined ? { location: patch.location?.trim() || null } : {}),
      })
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .where('deletedAt', 'is', null)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundError('Task', { taskId: id });
    }

    const children = await TaskRepository.listChildren(handle, { parentId: id, userId });
    return toTaskRecord(row, children.length > 0 ? 'task_list' : 'task');
  },

  // Soft delete: the row stays as a tombstone so devices that pull by
  // `updatedat` learn about the deletion. A task list takes its children along.
  async remove(handle: DbHandle, id: string, userId: string): Promise<TaskRecord> {
    const row = await TaskRepository.getOwned(handle, id, userId);
    if (!row) {
      throw new NotFoundError('Task', { taskId: id });
    }

    const children = await TaskRepository.listChildren(handle, { parentId: id, userId });
    const deletedAt = new Date();
    if (children.length > 0) {
      await handle
        .updateTable('app.tasks')
        .set({ deletedAt })
        .where('parentTaskId', '=', id)
        .where('ownerUserid', '=', userId)
        .where('deletedAt', 'is', null)
        .execute();
    }

    await handle
      .updateTable('app.tasks')
      .set({ deletedAt })
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .execute();

    return toTaskRecord(
      { ...row, deletedAt: deletedAt.toISOString() },
      children.length > 0 ? 'task_list' : 'task',
    );
  },

  // Undoes `remove`: brings the tombstone back, along with the children that were
  // deleted with it (same `deletedAt`), but not ones deleted earlier on their own.
  async restore(handle: DbHandle, id: string, userId: string): Promise<TaskRecord> {
    const row = await handle
      .selectFrom('app.tasks')
      .select('deletedAt')
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .where('deletedAt', 'is not', null)
      .executeTakeFirst();
    if (!row) {
      throw new NotFoundError('Task', { taskId: id });
    }

    await handle
      .updateTable('app.tasks')
      .set({ deletedAt: null })
      .where('ownerUserid', '=', userId)
      .where((eb) => eb.or([eb('id', '=', id), eb('parentTaskId', '=', id)]))
      .where('deletedAt', '=', row.deletedAt)
      .execute();

    return TaskRepository.load(handle, id, userId);
  },

  // Everything the user changed after the `since` position, tombstones
  // included, oldest first, for incremental sync. A position is the last row
  // seen as `(updatedAt, id)`; `updatedat` is compared at millisecond
  // precision because that is all an ISO cursor can carry.
  async listChangesSince(
    handle: DbHandle,
    input: { userId: string; since?: { updatedAt: string; id: string }; limit?: number },
  ): Promise<TaskRecord[]> {
    const changedAt = sql<Date>`date_trunc('milliseconds', updatedat)`;
    let q = handle.selectFrom('app.tasks').selectAll().where('ownerUserid', '=', input.userId);
    if (input.since) {
      const { updatedAt, id } = input.since;
      q = q.where(
        sql<boolean>`(${changedAt}, id) > (${new Date(updatedAt).toISOString()}::timestamptz, ${id}::uuid)`,
      );
    }

    const rows = await q
      .orderBy(changedAt)
      .orderBy('id', 'asc')
      .limit(input.limit ?? 500)
      .execute();

    const parentIds = new Set(rows.map((row) => row.parentTaskId).filter((id) => id !== null));
    return rows.map((row) => toTaskRecord(row, parentIds.has(row.id) ? 'task_list' : 'task'));
  },
};
