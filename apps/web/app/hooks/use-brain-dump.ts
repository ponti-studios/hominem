// Client data access for brain-dump capture: extraction stores a reviewable draft and returns
// its captureId; only `useCommitBrainDump` writes, invalidating tasks, notes, and that capture.
import { useApiClient } from '@hominem/rpc/react';
import type { BrainDumpCommitInput, BrainDumpExtractInput } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';

import { tasksKey, throwIfFailed } from './use-tasks';

const notesKey = ['notes'] as const;
export const captureKey = (captureId: string) => ['capture', captureId] as const;

const brainDumpTaskDraftSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueAt: z.string().optional(),
});

const brainDumpNoteDraftSchema = z.object({
  title: z.string().optional(),
  content: z.string(),
});

const brainDumpProposalSchema = z.object({
  tasks: z.array(brainDumpTaskDraftSchema),
  notes: z.array(brainDumpNoteDraftSchema),
  question: z.string().optional(),
});

const brainDumpExtractOutputSchema = z.object({
  captureId: z.string(),
  proposal: brainDumpProposalSchema,
});

const brainDumpCommitOutputSchema = z.object({
  tasks: z.array(z.object({ id: z.string(), title: z.string() })),
  notes: z.array(z.object({ id: z.string(), title: z.string().nullable(), content: z.string() })),
});

const brainDumpCaptureStateSchema = z.object({
  captureId: z.string(),
  status: z.enum(['draft', 'saved']),
  proposal: brainDumpProposalSchema,
  result: brainDumpCommitOutputSchema.nullable(),
});

export type BrainDumpProposalDraft = z.infer<typeof brainDumpProposalSchema>;
export type BrainDumpExtractResult = z.infer<typeof brainDumpExtractOutputSchema>;
export type BrainDumpSavedItems = z.infer<typeof brainDumpCommitOutputSchema>;
export type BrainDumpCaptureState = z.infer<typeof brainDumpCaptureStateSchema>;

export function useCaptureProposal(captureId: string | undefined) {
  const client = useApiClient();

  return useQuery({
    queryKey: captureKey(captureId ?? 'missing'),
    enabled: Boolean(captureId),
    staleTime: 1000 * 15,
    queryFn: async () => {
      const response = await client.api.capture[':captureId'].$get({
        param: { captureId: captureId ?? '' },
      });
      await throwIfFailed(response, 'Capture state unavailable.');
      return brainDumpCaptureStateSchema.parse(await response.json());
    },
  });
}

export function useExtractBrainDump() {
  const client = useApiClient();
  const [isPending, setIsPending] = useState(false);

  return {
    isPending,
    async extract(input: BrainDumpExtractInput): Promise<BrainDumpExtractResult> {
      setIsPending(true);
      try {
        const response = await client.api.capture.extract.$post({ json: input });
        await throwIfFailed(response, 'Brain dump extraction failed.');
        return brainDumpExtractOutputSchema.parse(await response.json());
      } finally {
        setIsPending(false);
      }
    },
  };
}

export function useCommitBrainDump() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: BrainDumpCommitInput) => {
      const response = await client.api.capture.commit.$post({ json: input });
      await throwIfFailed(response, 'Saving your brain dump failed.');
      return brainDumpCommitOutputSchema.parse(await response.json());
    },
    onSuccess: (_result, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tasksKey }),
        queryClient.invalidateQueries({ queryKey: notesKey }),
        ...(input.captureId
          ? [queryClient.invalidateQueries({ queryKey: captureKey(input.captureId) })]
          : []),
      ]),
  });
}
