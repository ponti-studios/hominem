import { useMutation, useQueryClient } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { taskKeys } from './query-keys';
import type { TaskPatch } from './sync/task-service';
import { getTaskService } from './task-service-instance';
import type { TaskListItem } from './task-types';

interface UpdateTaskInput {
  taskId: string;
  patch: TaskPatch;
}

export function useTaskUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, patch }: UpdateTaskInput) =>
      getTaskService().update(taskId, patch),
    onSuccess: (task) => {
      void askForReminders(task);
      // At once, so an edited field never flashes its old text.
      queryClient.setQueryData<TaskListItem[]>(taskKeys.all, (tasks) =>
        tasks?.map((candidate) => (candidate.id === task.id ? task : candidate)),
      );
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}
