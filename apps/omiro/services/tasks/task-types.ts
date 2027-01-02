type TaskStatus = 'pending' | 'completed';

export type TaskPriority = 'high' | 'medium' | 'low';

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  completedAt: string | null;
  priority: TaskPriority;
  /** The time slot it is done in. Both ends are set, or neither. */
  startAt: string | null;
  endAt: string | null;
  /** Kept for a task that has a length but no slot yet. */
  durationMinutes: number | null;
  /** The deadline, which is separate from the slot. */
  dueAt: string | null;
  location: string | null;
  parentTaskId: string | null;
  createdAt: string | null;
}

export type TaskListItem = Task;

export function taskDurationMinutes(
  task: Pick<Task, 'startAt' | 'endAt' | 'durationMinutes'>,
): number | null {
  if (!task.startAt || !task.endAt) {
    return task.durationMinutes;
  }
  const minutes = Math.round(
    (new Date(task.endAt).getTime() - new Date(task.startAt).getTime()) / 60_000,
  );
  return minutes > 0 ? minutes : null;
}

/**
 * Puts a task in a slot. Blocks made before slots and deadlines were separate carry their end as the
 * deadline too, so a deadline that equals the old end moves with it.
 */
export function slotPatch(
  task: Pick<Task, 'dueAt' | 'endAt'>,
  start: Date,
  minutes: number,
): Pick<Task, 'dueAt' | 'durationMinutes' | 'endAt' | 'startAt'> {
  const endAt = new Date(start.getTime() + minutes * 60_000).toISOString();
  return {
    startAt: start.toISOString(),
    endAt,
    durationMinutes: minutes,
    dueAt: task.dueAt && task.dueAt === task.endAt ? endAt : task.dueAt,
  };
}
