import { useApiClient } from '@hominem/rpc/react';
import type { CustomizeResumeApiRequest } from '@hominem/rpc/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { applyApplicationChanges } from './use-applications';

const tailoredResumeSchema = z.object({
  customizedResume: z.string().min(1),
  jobAnalysis: z
    .object({ requiredSkills: z.array(z.string()), recommendedKeywords: z.array(z.string()) })
    .nullable(),
});

export type JobAnalysis = NonNullable<z.infer<typeof tailoredResumeSchema>['jobAnalysis']>;

/** Writes a résumé for the posting and saves it to the application. */
export function useTailorResume(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (request: CustomizeResumeApiRequest) => {
      const response = await client.api.career.resume.customize.$post(undefined, {
        init: { body: JSON.stringify(request), headers: { 'Content-Type': 'application/json' } },
      });
      const { customizedResume, jobAnalysis } = tailoredResumeSchema.parse(await response.json());
      // Writing it is slow and costs money, so a failed save hands the text back instead of losing it.
      const saved = await client.api.career.applications.update
        .$post({ json: { id, data: { resumeUrl: customizedResume } } })
        .then(
          () => true,
          () => false,
        );
      return { jobAnalysis, resume: customizedResume, saved };
    },
    onSuccess: ({ resume, saved }) => {
      if (saved) {
        applyApplicationChanges(queryClient, id, { resumeUrl: resume });
      }
    },
  });
}
