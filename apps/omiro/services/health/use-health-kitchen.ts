import { useApiClient } from '@hominem/rpc/react';
import type { KitchenSnapshot, NewKitchenItemInput, NewKitchenMealInput } from '@hominem/rpc/types';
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

/** One change to send. A retry of the same change carries the same `id`. */
export type KitchenEdit = { key: string; send: (id: string) => Promise<unknown> };

export function useKitchenEdits() {
  const { items, meals } = useApiClient().api.health.kitchen;
  const edit = (change: unknown[], send: KitchenEdit['send']): KitchenEdit => ({
    key: JSON.stringify(change),
    send,
  });
  return {
    addItem: (json: NewKitchenItemInput) =>
      edit(['add', json], (id) => items.$post({ json, header: { 'idempotency-key': id } })),
    recount: (itemId: number, quantity: number) =>
      edit(['recount', itemId, quantity], (id) =>
        items[':id'].$patch({
          param: { id: String(itemId) },
          header: { 'idempotency-key': id },
          json: { quantity },
        }),
      ),
    restock: (itemId: number, amount: number) =>
      edit(['restock', itemId, amount], (id) =>
        items[':id'].restocks.$post({
          param: { id: String(itemId) },
          header: { 'idempotency-key': id },
          json: { amount },
        }),
      ),
    logMeal: (json: NewKitchenMealInput) =>
      edit(['meal', json], (id) => meals[':id'].$put({ param: { id }, json })),
    undoMeal: (mealId: string) =>
      edit(['undo', mealId], () => meals[':id'].$delete({ param: { id: mealId } })),
  };
}

export function useSaveKitchenEdit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ edit, id }: { edit: KitchenEdit; id: string }) => edit.send(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: healthKeys.kitchen() }),
  });
}

export function didServerReject(error: unknown): boolean {
  return isObject(error) && typeof error.status === 'number';
}
