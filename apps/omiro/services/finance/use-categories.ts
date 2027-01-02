import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { managedCategoriesSchema, type ManagedCategory } from './finance-schema';

export type CategoryChange =
  | { type: 'create'; name: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'merge'; fromIds: string[]; intoId: string }
  | { type: 'delete'; id: string };

export function useCategories() {
  const client = useApiClient();
  return useQuery<ManagedCategory[]>({
    queryKey: queryKeys.finance.categories.all,
    queryFn: async () => {
      const response = await client.api.finance.categories.list.$get();
      return managedCategoriesSchema.parse(await response.json()).categories;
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
        await categories.merge.$post({ json: { fromIds: change.fromIds, intoId: change.intoId } });
      }
    },
    // Category names show all over Finance. After a failure too: it may have changed elsewhere.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}
