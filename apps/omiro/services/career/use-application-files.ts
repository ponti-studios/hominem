import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  type ApplicationFile,
  applicationFilesSchema,
  uploadedDocumentSchema,
} from './applications-schema';
import { openFile } from './open-file';
import { documentForm, type PickedDocument } from './pick-document';

function useApplicationFilesQuery(id: string) {
  const client = useApiClient();
  return {
    queryKey: queryKeys.career.applications.files(id),
    queryFn: async (): Promise<ApplicationFile[]> => {
      const response = await client.api.career.applications[':id'].files.$get({ param: { id } });
      return applicationFilesSchema.parse(await response.json()).files;
    },
  };
}

export function useApplicationFiles(id: string) {
  return useQuery(useApplicationFilesQuery(id));
}

export function useAddApplicationFile(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (picked: PickedDocument) => {
      const upload = await client.api.career.documents.$post(undefined, {
        init: { body: documentForm('file', picked) },
      });
      const { document } = uploadedDocumentSchema.parse(await upload.json());
      await client.api.career.applications[':id'].files.create.$post({
        param: { id },
        json: { fileName: picked.name, fileUrl: document.url, fileType: picked.type || null },
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.files(id) }),
  });
}

export function useOpenApplicationFile(id: string) {
  const queryClient = useQueryClient();
  const query = useApplicationFilesQuery(id);
  return useMutation({
    mutationFn: async (fileId: string) => {
      // Links to stored files last five minutes, so the one on screen may have expired.
      const files = await queryClient.fetchQuery({ ...query, staleTime: 0 });
      const file = files.find((candidate) => candidate.id === fileId);
      if (!file) {
        throw new Error('This file was removed');
      }
      await openFile(file);
    },
  });
}

export function useDeleteApplicationFile(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (fileId: string) => {
      await client.api.career.applications[':id'].files.delete.$post({
        param: { id },
        json: { id: fileId },
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.files(id) }),
  });
}
