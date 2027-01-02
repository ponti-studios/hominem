import { useMutation, useQueryClient } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { taskKeys } from './query-keys';
import type { NewTaskInput } from './sync/task-service';
import { getTaskService } from './task-service-instance';

export function useTaskCreate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewTaskInput) => getTaskService().create(input),
    onSuccess: (task) => {
      void askForReminders(task);
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}
