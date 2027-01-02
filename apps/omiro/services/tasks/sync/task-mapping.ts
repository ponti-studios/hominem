import type { TaskChange } from '@hominem/rpc/types';

import type { Task, TaskPriority } from '../task-types';

export interface StoredTask extends Task {
  updatedAt: string | null;
  deletedAt: string | null;
}

export function toPriority(value: unknown): TaskPriority {
  return value === 'high' || value === 'low' ? value : 'medium';
}

export function fromServerTask(record: TaskChange): StoredTask {
  return {
    id: record.id,
    title: record.title,
    notes: record.description,
    status: record.status === 'completed' ? 'completed' : 'pending',
    completedAt: record.completedAt,
    priority: toPriority(record.priority),
    startAt: record.scheduledStartAt,
    endAt: record.scheduledEndAt,
    durationMinutes: record.durationMinutes,
    dueAt: record.dueAt,
    location: record.location,
    parentTaskId: record.parentTaskId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    deletedAt: record.deletedAt,
  };
}

export interface ServerTaskFields {
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueAt: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  durationMinutes: number | null;
  location: string | null;
}

/** The server refuses half a slot, so a start with no later end becomes the due time. */
export function withWholeSlot<T extends Pick<Task, 'dueAt' | 'endAt' | 'startAt'>>(task: T): T {
  const { dueAt, endAt, startAt } = task;
  return startAt && endAt && Date.parse(endAt) > Date.parse(startAt)
    ? task
    : { ...task, startAt: null, endAt: null, dueAt: dueAt ?? startAt };
}

export function toServerFields(task: Task): ServerTaskFields {
  return {
    title: task.title,
    description: task.notes,
    priority: task.priority,
    dueAt: task.dueAt,
    scheduledStartAt: task.startAt,
    scheduledEndAt: task.endAt,
    durationMinutes: task.durationMinutes,
    location: task.location,
  };
}

/** Only what an edit changed, so it leaves fields alone that were edited somewhere else. */
export function changedServerFields(before: Task, after: Task): Partial<ServerTaskFields> {
  const from = toServerFields(before);
  const to = toServerFields(after);
  const slotMoved =
    from.scheduledStartAt !== to.scheduledStartAt || from.scheduledEndAt !== to.scheduledEndAt;
  return {
    ...(from.title === to.title ? {} : { title: to.title }),
    ...(from.description === to.description ? {} : { description: to.description }),
    ...(from.priority === to.priority ? {} : { priority: to.priority }),
    ...(from.dueAt === to.dueAt ? {} : { dueAt: to.dueAt }),
    ...(slotMoved
      ? { scheduledStartAt: to.scheduledStartAt, scheduledEndAt: to.scheduledEndAt }
      : {}),
    ...(from.durationMinutes === to.durationMinutes ? {} : { durationMinutes: to.durationMinutes }),
    ...(from.location === to.location ? {} : { location: to.location }),
  };
}
