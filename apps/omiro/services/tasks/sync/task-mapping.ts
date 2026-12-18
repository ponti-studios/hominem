import type { TaskChange } from '@hominem/rpc/types';

import type { Task } from '../task-types';

export interface StoredTask extends Task {
  updatedAt: string | null;
  deletedAt: string | null;
}

export function fromServerTask(record: TaskChange): StoredTask {
  const startAt = record.scheduledStartAt;
  return {
    id: record.id,
    title: record.title,
    notes: record.description,
    status: record.status === 'completed' ? 'completed' : 'pending',
    completedAt: record.completedAt,
    priority: 'none',
    startAt,
    dueAt: record.dueAt ?? record.scheduledEndAt,
    location: record.location,
    listTitle: null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    deletedAt: record.deletedAt,
  };
}

export interface ServerTaskFields {
  title: string;
  description: string | null;
  dueAt: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  location: string | null;
}

export function toServerFields(
  task: Pick<Task, 'title' | 'notes' | 'startAt' | 'dueAt' | 'location'>,
): ServerTaskFields {
  const isBlock = Boolean(
    task.startAt && task.dueAt && Date.parse(task.dueAt) > Date.parse(task.startAt),
  );
  return {
    title: task.title,
    description: task.notes,
    dueAt: task.dueAt ?? task.startAt,
    scheduledStartAt: isBlock ? task.startAt : null,
    scheduledEndAt: isBlock ? task.dueAt : null,
    location: task.location,
  };
}
