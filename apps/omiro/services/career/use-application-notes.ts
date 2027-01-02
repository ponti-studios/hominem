import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type ApplicationNote, applicationNotesSchema } from './applications-schema';

export function useApplicationNotes(id: string) {
  const client = useApiClient();
  return useQuery<ApplicationNote[]>({
    queryKey: queryKeys.career.applications.notes(id),
    queryFn: async () => {
      const response = await client.api.career.applications[':id'].notes.$get({ param: { id } });
      return applicationNotesSchema.parse(await response.json()).notes;
    },
  });
}

/** Adds a note, or rewrites the one named by `noteId`. */
export function useSaveApplicationNote(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async ({ content, noteId }: { content: string; noteId?: string }) => {
      const { notes } = client.api.career.applications[':id'];
      if (noteId) {
        await notes.update.$post({ param: { id }, json: { id: noteId, content } });
        return;
      }
      await notes.create.$post({ param: { id }, json: { content } });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.notes(id) }),
  });
}

export function useDeleteApplicationNote(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (noteId: string) => {
      await client.api.career.applications[':id'].notes.delete.$post({
        param: { id },
        json: { id: noteId },
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.notes(id) }),
  });
}
