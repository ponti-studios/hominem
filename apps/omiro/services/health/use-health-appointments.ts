import { useApiClient } from '@hominem/rpc/react';
import type { CreateHealthAppointmentInput, HealthAppointment } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { healthKeys } from './query-keys';

export function useHealthAppointments() {
  const client = useApiClient();
  return useQuery<HealthAppointment[]>({
    queryKey: healthKeys.appointments(),
    queryFn: async () => {
      const res = await client.api.health.appointments.$get();
      const body = await res.json();
      return body.appointments;
    },
  });
}

export function useCreateHealthAppointment() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateHealthAppointmentInput): Promise<HealthAppointment> => {
      const res = await client.api.health.appointments.$post({ json: input });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: healthKeys.appointments() }),
  });
}

export function useRemoveHealthAppointment() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      await client.api.health.appointments[':id'].$delete({ param: { id } });
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData<HealthAppointment[]>(healthKeys.appointments(), (current) =>
        current?.filter((appointment) => appointment.id !== id),
      );
      void queryClient.invalidateQueries({ queryKey: healthKeys.appointments() });
    },
  });
}
