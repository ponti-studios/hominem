import { useMutation, useQueryClient } from '@tanstack/react-query';

import { taskKeys } from './query-keys';
import { getTaskService } from './task-service-instance';

interface CompleteTaskInput {
  taskId: string;
  completed: boolean;
}

export function useTaskComplete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, completed }: CompleteTaskInput) =>
      getTaskService().complete(taskId, completed),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
  });
}
