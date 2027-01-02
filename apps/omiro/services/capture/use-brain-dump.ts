import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { BrainDumpCommitInput } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { localTimeZone } from '~/services/date/format-date';
import { invalidateInboxQueries } from '~/services/inbox/inbox-refresh';
import { askForReminders } from '~/services/tasks/notifications/reminder-access';
import { getTaskService } from '~/services/tasks/task-service-instance';

import {
  captureStateSchema,
  extractedSchema,
  savedItemsSchema,
  type CaptureState,
  type SavedItems,
} from './capture-schema';

/** Sorts a ramble into tasks and notes to review. Saves none of them. */
export function useExtractBrainDump() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (text: string) => {
      const response = await client.api.capture.extract.$post({
        json: { text, referenceDate: new Date().toISOString(), timezone: localTimeZone() },
      });
      return extractedSchema.parse(await response.json());
    },
  });
}

/** Whether a proposal was already saved, here or on another device. */
export function useCaptureState(captureId: string) {
  const client = useApiClient();
  return useQuery<CaptureState>({
    queryKey: queryKeys.capture.detail(captureId),
    queryFn: async () => {
      const response = await client.api.capture[':captureId'].$get({ param: { captureId } });
      return captureStateSchema.parse(await response.json());
    },
  });
}

export function useSaveBrainDump() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: BrainDumpCommitInput): Promise<SavedItems> => {
      const response = await client.api.capture.commit.$post({ json });
      return savedItemsSchema.parse(await response.json());
    },
    onSuccess: (result, { captureId }) => {
      if (captureId) {
        queryClient.setQueryData<CaptureState>(queryKeys.capture.detail(captureId), {
          result,
          status: 'saved',
        });
      }
      if (result.tasks.length > 0) {
        void getTaskService().sync();
      }
      const due = result.tasks.find((task) => task.dueAt);
      if (due) {
        void askForReminders({ dueAt: due.dueAt, startAt: null });
      }
      if (result.notes.length > 0) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.notes.all });
        void invalidateInboxQueries(queryClient);
      }
    },
  });
}
