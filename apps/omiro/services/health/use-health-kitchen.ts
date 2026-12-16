import { useApiClient } from '@hominem/rpc/react';
import { isObject } from '@hominem/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { KitchenEditRequest, KitchenSnapshot } from './health-types';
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

// The RPC client throws errors carrying the HTTP `status` when the server answered (validation,
// auth, conflict) — those definitely did not save. Anything without a status (network drop,
// timeout) may have saved, so an unconfirmed edit keeps its idempotency key for a safe retry.
export function didServerReject(error: unknown): boolean {
  return isObject(error) && typeof error.status === 'number';
}
