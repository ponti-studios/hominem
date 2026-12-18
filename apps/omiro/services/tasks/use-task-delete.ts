import { useMutation, useQueryClient } from '@tanstack/react-query';

import { taskKeys } from './query-keys';
import { getTaskService } from './task-service-instance';

export function useTaskDelete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (taskId: string) => getTaskService().remove(taskId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
  });
}
