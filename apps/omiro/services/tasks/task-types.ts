type TaskStatus = 'pending' | 'completed';

export type TaskPriority = 'none' | 'high' | 'medium' | 'low';

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  completedAt: string | null;
  priority: TaskPriority;
  startAt: string | null;
  dueAt: string | null;
  location: string | null;
  listTitle: string | null;
  createdAt: string | null;
}

export type TaskListItem = Task;

export function taskDurationMinutes(task: Pick<Task, 'startAt' | 'dueAt'>): number | null {
  if (!task.startAt || !task.dueAt) {
    return null;
  }
  const minutes = Math.round(
    (new Date(task.dueAt).getTime() - new Date(task.startAt).getTime()) / 60_000,
  );
  return minutes > 0 ? minutes : null;
}
