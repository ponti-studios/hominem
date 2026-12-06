import { useApiClient } from '@hominem/rpc/react';
import type { TasksCommandInput, TaskStep } from '@hominem/rpc/types';
import { useMutation } from '@tanstack/react-query';

import { askForReminders } from './notifications/reminder-access';
import { getTaskService } from './task-service-instance';

// The box talks to the server, so queued local edits have to get there first:
// otherwise it would answer about a list that is out of date.
async function pushLocalEdits() {
  const result = await getTaskService().sync();
  if (!result?.online) {
    throw new Error('Tasks could not reach the server');
  }
}

/** One sentence in, every change it asked for out, then pulled into the local list. */
export function useTaskCommand() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (input: Omit<TasksCommandInput, 'timezone'>) => {
      await pushLocalEdits();
      const response = await client.api.tasks.command.$post({
        json: { ...input, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      const result = await response.json();
      if (result.changes.length > 0) {
        await getTaskService().sync();
        // Same as adding or editing a dated task by hand: this is when to ask for reminders.
        for (const { task } of result.changes) {
          void askForReminders({ startAt: task.scheduledStartAt, dueAt: task.dueAt });
        }
      }
      return result;
    },
    // Offline has to fail at once so the text can be saved as a plain task, not wait paused.
    networkMode: 'always',
    // A command applies its writes each time it runs, so a retry after a lost response
    // would add the same task twice.
    retry: false,
  });
}

/** Confirmed deletes and Undo. */
export function useTaskSteps() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (steps: TaskStep[]) => {
      await pushLocalEdits();
      const response = await client.api.tasks.steps.$post({ json: { steps } });
      const result = await response.json();
      await getTaskService().sync();
      return result;
    },
    networkMode: 'always',
    retry: false,
  });
}
