import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  CareerApplicationCreateInput,
  CareerApplicationUpdateInput,
} from '@hominem/rpc/types';
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import {
  type Application,
  applicationDetailSchema,
  type ApplicationsPage,
  applicationsPageSchema,
  type ApplicationStatus,
  savedApplicationSchema,
} from './applications-schema';

const PAGE_SIZE = '50';

export function useApplications(status: ApplicationStatus | null) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.career.applications.list(status),
    initialPageParam: '',
    queryFn: async ({ pageParam }) => {
      const response = await client.api.career.applications.$get({
        query: {
          limit: PAGE_SIZE,
          ...(status ? { status } : {}),
          ...(pageParam ? { before: pageParam } : {}),
        },
      });
      return applicationsPageSchema.parse(await response.json());
    },
    getNextPageParam: (page) => page.next,
  });
}

export function useApplication(id: string) {
  const client = useApiClient();
  return useQuery<Application | null>({
    queryKey: queryKeys.career.applications.detail(id),
    queryFn: async () => {
      const response = await client.api.career.applications[':id'].$get({ param: { id } });
      return applicationDetailSchema.parse(await response.json()).application;
    },
  });
}

export function useCreateApplication() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (input: CareerApplicationCreateInput) => {
      const response = await client.api.career.applications.create.$post({ json: input });
      const application = savedApplicationSchema.parse(await response.json());
      // The API answers 200 with the saved application when this posting is already tracked.
      return { application, existed: response.status === 200 };
    },
    // Not awaited: the form leaves for the new application first.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.all });
    },
  });
}

type ApplicationChanges = CareerApplicationUpdateInput['data'];

export function applyApplicationChanges(
  queryClient: QueryClient,
  id: string,
  changes: Partial<Application>,
) {
  queryClient.setQueryData<Application | null>(
    queryKeys.career.applications.detail(id),
    (current) => current && { ...current, ...changes },
  );
  queryClient.setQueriesData<InfiniteData<ApplicationsPage>>(
    { queryKey: queryKeys.career.applications.lists },
    (current) =>
      current && {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          applications: page.applications.map((application) =>
            application.id === id ? { ...application, ...changes } : application,
          ),
        })),
      },
  );
  void queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.lists });
  void queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.detail(id) });
}

export function useUpdateApplication(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: ApplicationChanges) => {
      const response = await client.api.career.applications.update.$post({ json: { id, data } });
      return savedApplicationSchema.parse(await response.json());
    },
    onSuccess: (saved, { resumeUrl }) =>
      applyApplicationChanges(queryClient, id, {
        ...saved,
        ...(resumeUrl === undefined ? {} : { resumeUrl }),
      }),
  });
}

export function useDeleteApplication(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await client.api.career.applications.delete.$post({ json: { id } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.career.applications.lists });
    },
  });
}
