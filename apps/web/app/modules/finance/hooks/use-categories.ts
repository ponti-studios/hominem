import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export type ManagedCategory = { id: string; name: string; transactionCount: number };

export type CategoryChange =
  | { type: 'create'; name: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'merge'; fromIds: string[]; intoId: string }
  | { type: 'delete'; id: string };

export function useCategories() {
  const client = useApiClient();

  return useQuery({
    queryKey: queryKeys.finance.categories.all,
    queryFn: async (): Promise<ManagedCategory[]> => {
      // The client throws the API's own message on failure, here and below.
      const response = await client.api.finance.categories.list.$get();
      return (await response.json()).categories;
    },
  });
}

export function useChangeCategory() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (change: CategoryChange) => {
      const { categories } = client.api.finance;
      if (change.type === 'create') {
        await categories.create.$post({ json: { name: change.name } });
      } else if (change.type === 'rename') {
        await categories.rename.$post({ json: { id: change.id, name: change.name } });
      } else if (change.type === 'delete') {
        await categories.delete.$post({ json: { id: change.id } });
      } else {
        await categories.merge.$post({
          json: { fromIds: change.fromIds, intoId: change.intoId },
        });
      }
    },
    // Names and totals show all over Finance, so refresh the lot.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.finance.all }),
  });
}
