import type { StoredTask } from '../sync/task-mapping';
import type { TaskPatch, TaskService } from '../sync/task-service';

export const REMINDER_CATEGORY = 'task-reminder';

export const REMINDER_ACTION = { complete: 'complete', snooze: 'snooze' } as const;

const SNOOZE_MINUTES = 60;

export function snoozePatch(task: Pick<StoredTask, 'startAt' | 'dueAt'>, now: Date): TaskPatch {
  const next = new Date(now.getTime() + SNOOZE_MINUTES * 60_000);
  if (!task.startAt) {
    return { dueAt: next.toISOString() };
  }
  const length = task.dueAt
    ? new Date(task.dueAt).getTime() - new Date(task.startAt).getTime()
    : null;
  return {
    startAt: next.toISOString(),
    dueAt: length === null ? null : new Date(next.getTime() + length).toISOString(),
  };
}

interface ReminderResponse {
  actionIdentifier: string;
  taskId: unknown;
}

export function applyReminderAction(
  service: Pick<TaskService, 'get' | 'complete' | 'update'>,
  { actionIdentifier, taskId }: ReminderResponse,
  now: Date,
): boolean {
  if (typeof taskId !== 'string') {
    return false;
  }
  const task = service.get(taskId);
  if (!task || task.status !== 'pending' || task.deletedAt) {
    return false;
  }
  if (actionIdentifier === REMINDER_ACTION.complete) {
    service.complete(taskId, true);
    return true;
  }
  if (actionIdentifier === REMINDER_ACTION.snooze) {
    service.update(taskId, snoozePatch(task, now));
    return true;
  }
  return false;
}
