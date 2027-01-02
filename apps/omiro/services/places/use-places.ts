import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  LogVisitInput,
  MyVisitsOutput,
  PlaceCreateInput,
  PlaceDetailOutput,
  PlacesListOutput,
  PlaceVisitsOutput,
  UpdateVisitInput,
} from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  placeListsSchema,
  placeSchema,
  placesSchema,
  placeVisitsSchema,
  visitHistorySchema,
  type PlaceLists,
} from './places-schema';

export function usePlaces() {
  const client = useApiClient();
  return useQuery<PlacesListOutput>({
    queryKey: queryKeys.places.list,
    queryFn: async () => placesSchema.parse(await (await client.api.places.$get()).json()),
  });
}

export function usePlaceLists() {
  const client = useApiClient();
  return useQuery<PlaceLists>({
    queryKey: queryKeys.places.lists,
    queryFn: async () => placeListsSchema.parse(await (await client.api.lists.$get()).json()),
  });
}

export function usePlace(id: string | undefined) {
  const client = useApiClient();
  return useQuery<PlaceDetailOutput>({
    queryKey: queryKeys.places.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) {
        throw new Error('Place id is required');
      }
      const response = await client.api.places[':id'].$get({ param: { id } });
      return placeSchema.parse(await response.json());
    },
  });
}

export function usePlaceVisits(id: string | undefined) {
  const client = useApiClient();
  return useQuery<PlaceVisitsOutput>({
    queryKey: queryKeys.places.visits(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) {
        throw new Error('Place id is required');
      }
      const response = await client.api.places[':id'].visits.$get({ param: { id } });
      return placeVisitsSchema.parse(await response.json());
    },
  });
}

/** The most the API returns. It has no way to ask for older visits than these. */
export const VISIT_HISTORY_LIMIT = 100;

export function useVisitHistory({ enabled }: { enabled: boolean }) {
  const client = useApiClient();
  return useQuery<MyVisitsOutput>({
    queryKey: queryKeys.places.visitHistory,
    enabled,
    queryFn: async () => {
      const response = await client.api.places.visits.$get({
        query: { limit: String(VISIT_HISTORY_LIMIT) },
      });
      return visitHistorySchema.parse(await response.json());
    },
  });
}

export function useSavePlace() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceCreateInput) =>
      placeSchema.parse(await (await client.api.places.$post({ json: input })).json()),
    onSuccess: (place) => {
      queryClient.setQueryData<PlaceDetailOutput>(queryKeys.places.detail(place.id), place);
      return queryClient.invalidateQueries({ queryKey: queryKeys.places.list });
    },
  });
}

export function useDeletePlace() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await client.api.places[':id'].$delete({ param: { id } });
    },
    // Not awaited: waiting for the lists would unmount the open card before its own callback
    // could close it.
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.places.detail(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.list });
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.lists });
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.allVisits });
    },
  });
}

/** Takes a place someone else saved out of a list that you can change. */
export function useRemoveFromList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ listId, placeId }: { listId: string; placeId: string }) => {
      await client.api.places[':id'].lists[':listId'].$delete({ param: { id: placeId, listId } });
    },
    // Not awaited, for the same reason as deleting a place.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.lists });
    },
  });
}

export function useSetPlaceInList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      included,
      listId,
      placeId,
    }: {
      included: boolean;
      listId: string;
      placeId: string;
    }) => {
      if (included) {
        await client.api.places[':id'].lists.$post({
          param: { id: placeId },
          json: { listIds: [listId] },
        });
        return;
      }
      await client.api.places[':id'].lists[':listId'].$delete({ param: { id: placeId, listId } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.lists }),
  });
}

export function useCreatePlaceList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      await client.api.lists.$post({ json: { name } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.lists }),
  });
}

export function useLogVisit(placeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LogVisitInput) => {
      await client.api.places[':id'].visits.$post({ param: { id: placeId }, json: input });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.allVisits }),
  });
}

export function useUpdateVisit() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input, visitId }: { input: UpdateVisitInput; visitId: string }) => {
      await client.api.places.visits[':visitId'].$patch({ param: { visitId }, json: input });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.allVisits }),
  });
}

export function useDeleteVisit() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (visitId: string) => {
      await client.api.places.visits[':visitId'].$delete({ param: { visitId } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.allVisits }),
  });
}
