import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  CareerEngagement,
  CareerEngagementCreateInput,
  CareerProject,
  CareerProjectCreateInput,
  CareerProjectUpdateInput,
} from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useCareerPages, useCareerWrite } from './career-client';
import { careerEngagementSchema, careerProjectSchema } from './career-schema';

export function useCareerEngagements() {
  return useCareerPages(queryKeys.career.engagements.list, async (career, query) => {
    const response = await career.engagements.$get({ query });
    const page = z
      .object({ engagements: z.array(careerEngagementSchema), nextCursor: z.string().nullable() })
      .parse(await response.json());
    return { items: page.engagements, next: page.nextCursor };
  });
}

export function useCareerEngagement(id: string | undefined) {
  const client = useApiClient();
  return useQuery<CareerEngagement>({
    queryKey: queryKeys.career.engagements.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      const response = await client.api.career.engagements[':id'].$get({ param: { id: id ?? '' } });
      return careerEngagementSchema.parse(await response.json());
    },
  });
}

export function useSaveCareerEngagement() {
  return useCareerWrite(
    async (career, { data, id }: { data: CareerEngagementCreateInput; id?: string }) => {
      const response = id
        ? await career.engagements.update.$post({ json: { data, id } })
        : await career.engagements.create.$post({ json: data });
      return careerEngagementSchema.parse(await response.json());
    },
    {
      onWritten: (queryClient, engagement) =>
        queryClient.setQueryData<CareerEngagement>(
          queryKeys.career.engagements.detail(engagement.id),
          engagement,
        ),
      stale: [queryKeys.career.engagements.list, queryKeys.career.projects.all],
    },
  );
}

// A deleted record's own query is left alone: its screen is still closing and would ask for it again.
export function useDeleteCareerEngagement() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.engagements.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.engagements.list, queryKeys.career.projects.all] },
  );
}

export function useCareerProjects() {
  return useCareerPages(queryKeys.career.projects.list, async (career, query) => {
    const response = await career.projects.$get({ query });
    const page = z
      .object({ nextCursor: z.string().nullable(), projects: z.array(careerProjectSchema) })
      .parse(await response.json());
    return { items: page.projects, next: page.nextCursor };
  });
}

export function useCareerProject(id: string | undefined) {
  const client = useApiClient();
  return useQuery<CareerProject>({
    queryKey: queryKeys.career.projects.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      const response = await client.api.career.projects[':id'].$get({ param: { id: id ?? '' } });
      return careerProjectSchema.parse(await response.json());
    },
  });
}

type ProjectWrite =
  | { data: CareerProjectCreateInput; id?: undefined }
  | { data: CareerProjectUpdateInput['data']; id: string };

export function useSaveCareerProject() {
  return useCareerWrite(
    async (career, input: ProjectWrite) => {
      const response =
        input.id === undefined
          ? await career.projects.create.$post({ json: input.data })
          : await career.projects.update.$post({ json: input });
      return careerProjectSchema.parse(await response.json());
    },
    {
      onWritten: (queryClient, project) =>
        queryClient.setQueryData<CareerProject>(
          queryKeys.career.projects.detail(project.id),
          project,
        ),
      stale: [queryKeys.career.projects.list],
    },
  );
}

export function useDeleteCareerProject() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.projects.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.projects.list] },
  );
}
