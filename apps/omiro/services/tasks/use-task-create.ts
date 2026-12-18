import { useMutation, useQueryClient } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { taskKeys } from './query-keys';
import { getTaskService } from './task-service-instance';
import type { TaskPriority } from './task-types';

interface CreateTaskInput {
  title: string;
  notes?: string | null;
  priority?: TaskPriority;
  startAt?: string | null;
  dueAt?: string | null;
  location?: string | null;
}

export function useTaskCreate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ title, notes, startAt, dueAt, location }: CreateTaskInput) =>
      getTaskService().create({ title, notes, startAt, dueAt, location }),
    onSuccess: (task) => {
      void askForReminders(task);
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}
