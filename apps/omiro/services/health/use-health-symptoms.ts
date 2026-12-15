import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { HealthSymptom } from './health-types';
import { healthKeys } from './query-keys';

export function useHealthSymptoms() {
  const client = useApiClient();
  return useQuery<HealthSymptom[]>({
    queryKey: healthKeys.symptoms(),
    queryFn: async () => {
      const res = await client.api.health.symptoms.$get();
      const body = await res.json();
      return body.symptoms;
    },
  });
}

export function useCreateHealthSymptom() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      description?: string | null;
    }): Promise<HealthSymptom> => {
      const res = await client.api.health.symptoms.$post({
        json: {
          name: input.name,
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: healthKeys.symptoms() }),
  });
}

export function useUpdateHealthSymptom() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      painLevel: number | null;
      notes: string | null;
    }): Promise<HealthSymptom> => {
      const res = await client.api.health.symptoms[':id'].$patch({
        param: { id: input.id },
        json: { painLevel: input.painLevel, notes: input.notes },
      });
      return res.json();
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<HealthSymptom[]>(healthKeys.symptoms(), (current) =>
        current?.map((symptom) => (symptom.id === updated.id ? updated : symptom)),
      );
      void queryClient.invalidateQueries({ queryKey: healthKeys.symptoms() });
    },
  });
}

export function useResolveHealthSymptom() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<HealthSymptom> => {
      const res = await client.api.health.symptoms[':id'].resolve.$post({ param: { id } });
      return res.json();
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<HealthSymptom[]>(healthKeys.symptoms(), (current) =>
        current?.map((symptom) => (symptom.id === updated.id ? updated : symptom)),
      );
      void queryClient.invalidateQueries({ queryKey: healthKeys.symptoms() });
    },
  });
}

export function useRemoveHealthSymptom() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      await client.api.health.symptoms[':id'].$delete({ param: { id } });
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData<HealthSymptom[]>(healthKeys.symptoms(), (current) =>
        current?.filter((symptom) => symptom.id !== id),
      );
      void queryClient.invalidateQueries({ queryKey: healthKeys.symptoms() });
    },
  });
}
