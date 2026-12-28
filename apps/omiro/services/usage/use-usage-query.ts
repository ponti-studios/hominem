import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { PlanMonthlyUsageStatus } from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';

export const useMonthlyUsage = () => {
  const client = useApiClient();

  return useQuery<PlanMonthlyUsageStatus>({
    queryKey: queryKeys.usage.monthly,
    queryFn: async () => {
      const res = await client.api.usage.monthly.v2.$get();
      return res.json();
    },
  });
};
