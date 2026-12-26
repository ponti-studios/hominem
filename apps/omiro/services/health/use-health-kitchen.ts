import { useApiClient } from '@hominem/rpc/react';
import type { KitchenEditRequest, KitchenSnapshot } from '@hominem/rpc/types';
import { isObject } from '@hominem/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { healthKeys } from './query-keys';

export function useHealthKitchen() {
  const client = useApiClient();
  return useQuery<KitchenSnapshot>({
    queryKey: healthKeys.kitchen(),
    queryFn: async () => {
      const res = await client.api.health.kitchen.$get();
      return res.json();
    },
  });
}

export function useApplyKitchenEdit() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      request: KitchenEditRequest;
    }): Promise<KitchenSnapshot> => {
      const res = await client.api.health.kitchen.apply.$post({ json: input });
      return res.json();
    },
    onSuccess: (snapshot) => {
      queryClient.setQueryData<KitchenSnapshot>(healthKeys.kitchen(), snapshot);
    },
  });
}

export function didServerReject(error: unknown): boolean {
  return isObject(error) && typeof error.status === 'number';
}
