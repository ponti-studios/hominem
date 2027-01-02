import { queryKeys, useApiClient } from '@hominem/rpc/react';
import {
  type QueryClient,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';

import { type ResumeDocument, resumeDocumentsSchema } from './applications-schema';
import { documentForm, type PickedDocument } from './pick-document';
import { followResumeAnalysis, isFinished, type ResumeAnalysis } from './resume-analysis';

const profileSchema = z.object({ profile: z.object({}).nullable() });
const startedSchema = z.object({ jobId: z.string() });

/** PDFs uploaded before. Other documents share the same storage, but only a PDF can be read. */
export function useResumeDocuments() {
  const client = useApiClient();
  return useQuery<ResumeDocument[]>({
    queryKey: queryKeys.career.resume.documents,
    queryFn: async () => {
      const response = await client.api.career.documents.$get();
      const { documents } = resumeDocumentsSchema.parse(await response.json());
      return documents.filter((document) => document.name.toLowerCase().endsWith('.pdf'));
    },
  });
}

export function useDeleteResumeDocument() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await client.api.career.documents[':id'].$delete({ param: { id } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.career.resume.documents }),
  });
}

function forgetJob(queryClient: QueryClient, jobId: string | null) {
  queryClient.setQueryData(queryKeys.career.resume.job, null);
  queryClient.removeQueries({ queryKey: queryKeys.career.resume.analysis(jobId) });
}

/** The analysis in progress, kept outside the screen so leaving it does not lose the work. */
export function useResumeJob() {
  const queryClient = useQueryClient();
  const { data: jobId = null } = useQuery<string | null>({
    queryKey: queryKeys.career.resume.job,
    queryFn: skipToken,
  });
  return { jobId, clearJob: () => forgetJob(queryClient, jobId) };
}

/**
 * Starts reading a résumé. Someone with no profile has nothing to compare it with, and only the
 * convert route can set their name, so their profile is created from it outright.
 */
export function useStartResumeImport() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (source: PickedDocument | { fileId: string }) => {
      const { profile } = profileSchema.parse(
        await (await client.api.career.profile.$get()).json(),
      );
      const { analyze, convert } = client.api.career.resume;
      const form = 'fileId' in source ? new FormData() : documentForm('pdf', source);
      if ('fileId' in source) {
        form.append('fileId', source.fileId);
      }
      if (!profile) {
        await convert.$post(undefined, { init: { body: form } });
        return null;
      }
      const response = await analyze.$post(undefined, { init: { body: form } });
      return startedSchema.parse(await response.json()).jobId;
    },
    onSuccess: (jobId) => {
      queryClient.setQueryData(queryKeys.career.resume.job, jobId);
      void queryClient.invalidateQueries({
        queryKey: jobId ? queryKeys.career.resume.documents : queryKeys.career.all,
      });
    },
  });
}

export function useResumeAnalysis(jobId: string | null) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const queryKey = queryKeys.career.resume.analysis(jobId);
  return useQuery<ResumeAnalysis>({
    queryKey,
    // Progress is stale, so coming back to the screen follows the rest of it.
    staleTime: ({ state }) => (state.data && isFinished(state.data) ? Infinity : 0),
    queryFn: jobId
      ? async ({ signal }) => {
          const response = await client.api.career.resume.jobs[':id'].stream.$get({
            param: { id: jobId },
          });
          return followResumeAnalysis({
            body: response.body,
            onEvent: (event) => queryClient.setQueryData(queryKey, event),
            signal,
          });
        }
      : skipToken,
  });
}

export function useApplyResumeImport() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (selection: { jobId: string; listKeys: string[]; scalarKeys: string[] }) => {
      await client.api.career.resume.import.$post({ json: selection });
    },
    onSuccess: (_, { jobId }) => {
      // Applying ends the job on the server, so its stream must be gone before career data refetches.
      forgetJob(queryClient, jobId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.career.all });
    },
  });
}

const failureSchema = z.object({ error: z.string() });

/** The résumé routes put their reason in `error`, which the client hands over as the raw body. */
export function resumeFailure(error: Error) {
  try {
    return failureSchema.parse(JSON.parse(error.message)).error;
  } catch {
    return error.message;
  }
}
