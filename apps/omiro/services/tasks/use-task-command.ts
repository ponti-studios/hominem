import { useApiClient } from '@hominem/rpc/react';
import type { TasksCommandInput, TaskStep } from '@hominem/rpc/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { taskKeys } from './query-keys';
import { getTaskService } from './task-service-instance';

async function pushLocalEdits() {
  const result = await getTaskService().sync();
  if (!result?.online) {
    throw new Error('Tasks could not reach the server');
  }
}

export function useTaskCommand() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<TasksCommandInput, 'timezone'>) => {
      await pushLocalEdits();
      const response = await client.api.tasks.command.$post({
        json: { ...input, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      const result = await response.json();
      if (result.changes.length > 0) {
        await getTaskService().sync();
        for (const { task } of result.changes) {
          void askForReminders({ startAt: task.scheduledStartAt, dueAt: task.dueAt });
        }
      }
      return result;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
    networkMode: 'always',
    retry: false,
  });
}

export function useTaskSteps() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (steps: TaskStep[]) => {
      await pushLocalEdits();
      const response = await client.api.tasks.steps.$post({ json: { steps } });
      const result = await response.json();
      await getTaskService().sync();
      return result;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.all }),
    networkMode: 'always',
    retry: false,
  });
}
