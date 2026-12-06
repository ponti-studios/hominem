import { useApiClient } from '@hominem/rpc/react';
import type { TasksCommandInput, TaskStep } from '@hominem/rpc/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { tasksKey, throwIfFailed } from './use-tasks';

/** One sentence in, every change it asked for out. */
export function useTaskCommand() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: Omit<TasksCommandInput, 'timezone'>) => {
      const response = await client.api.tasks.command.$post({
        json: { ...input, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      await throwIfFailed(response, 'That didn’t go through.');
      return response.json();
    },
    onSuccess: (result) =>
      result.changes.length > 0 ? queryClient.invalidateQueries({ queryKey: tasksKey }) : null,
  });
}

/** Confirmed deletes and Undo. */
export function useTaskSteps() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (steps: TaskStep[]) => {
      const response = await client.api.tasks.steps.$post({ json: { steps } });
      await throwIfFailed(response, 'That didn’t go through.');
      return response.json();
    },
    // Not awaited: after deleting the task on screen, its refetch only ends once retries give up.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKey });
    },
  });
}
