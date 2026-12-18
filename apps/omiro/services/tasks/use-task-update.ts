import { useMutation } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { getTaskService } from './task-service-instance';
import type { Task } from './task-types';

interface UpdateTaskInput {
  taskId: string;
  patch: Partial<Pick<Task, 'title' | 'notes' | 'startAt' | 'dueAt' | 'location'>>;
}

export function useTaskUpdate() {
  return useMutation({
    mutationFn: async ({ taskId, patch }: UpdateTaskInput) =>
      getTaskService().update(taskId, patch),
    onSuccess: (task) => {
      void askForReminders(task);
    },
  });
}
