import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { getTaskService } from '~/services/tasks/task-service-instance';

import {
  suggestionActionSchema,
  suggestionsSchema,
  type SuggestionAction,
  type SuggestionActionKind,
  type SuggestionsOverview,
} from './proactivity-schema';

const overviewKey = queryKeys.proactivity.overview;

/** The tasks API refuses a longer title, though a suggestion may come with one. */
export const MAX_TASK_TITLE = 120;

export function useSuggestions() {
  const client = useApiClient();
  return useQuery<SuggestionsOverview>({
    queryKey: overviewKey,
    queryFn: async () =>
      suggestionsSchema.parse(await (await client.api.proactivity.overview.$get()).json()),
  });
}

export function useCheckGoals() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await client.api.proactivity.run.$post();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: overviewKey }),
  });
}

function recordAction(queryClient: QueryClient, action: SuggestionAction) {
  queryClient.setQueryData<SuggestionsOverview>(
    overviewKey,
    (current) =>
      current && {
        ...current,
        actions: [...current.actions.filter((row) => row.id !== action.id), action],
      },
  );
  // Not awaited: pausing and resuming also change the goal, but the screen can move on first.
  void queryClient.invalidateQueries({ queryKey: overviewKey });
}

export interface TaskEdit {
  title?: string;
  dueAt?: string | null;
}

export interface ApplySuggestionInput {
  goalId: string;
  kind: SuggestionActionKind;
  triggerId: string;
  /** What the person changed about the suggested task before adding it. */
  taskEdit?: TaskEdit;
  /** A snooze that has run out still counts as applied, and would be returned instead of a new one. */
  expiredSnoozeId?: string;
}

/** Resolves with whether the edits reached the task; the task itself is added either way. */
async function editAddedTask(taskId: string, edit: TaskEdit) {
  const tasks = getTaskService();
  await tasks.sync();
  const task = tasks.get(taskId);
  if (!task) {
    return false;
  }
  tasks.update(taskId, { ...edit, title: (edit.title ?? task.title).slice(0, MAX_TASK_TITLE) });
  return true;
}

export function useApplySuggestion() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ expiredSnoozeId, taskEdit, ...json }: ApplySuggestionInput) => {
      if (expiredSnoozeId) {
        await client.api.proactivity.actions[':id'].undo.$post({ param: { id: expiredSnoozeId } });
      }
      const response = await client.api.proactivity.actions.$post({ json });
      const action = suggestionActionSchema.parse(await response.json());
      if (action.kind !== 'task.create' || !action.taskId) {
        return { action, edited: true };
      }
      if (taskEdit) {
        return { action, edited: await editAddedTask(action.taskId, taskEdit) };
      }
      void getTaskService().sync();
      return { action, edited: true };
    },
    onSuccess: ({ action }) => recordAction(queryClient, action),
  });
}

export function useUndoSuggestion() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await client.api.proactivity.actions[':id'].undo.$post({ param: { id } });
      return suggestionActionSchema.parse(await response.json());
    },
    onSuccess: (action) => {
      recordAction(queryClient, action);
      if (action.kind === 'task.create') {
        void getTaskService().sync();
      }
    },
  });
}
