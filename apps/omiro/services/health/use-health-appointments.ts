import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { HealthAppointment } from './health-types';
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
    mutationFn: async (input: {
      doctorName: string;
      specialty: string;
      location: string;
      date: string;
      time: string;
    }): Promise<HealthAppointment> => {
      const res = await client.api.health.appointments.$post({
        json: {
          doctorName: input.doctorName,
          specialty: input.specialty,
          location: input.location,
          date: input.date,
          time: input.time,
        },
      });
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
