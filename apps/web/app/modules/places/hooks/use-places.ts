import { useApiClient } from '@hominem/rpc/react';
import type {
  AcceptInviteInput,
  CreateInviteInput,
  PlaceListCreateInput,
  PlaceListUpdateInput,
  LogVisitInput,
  PlaceAddToListsInput,
  PlaceCreateInput,
  PlaceUpdateInput,
  UpdateVisitInput,
} from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const placesKeys = {
  all: ['places'] as const,
  places: {
    all: ['places', 'places'] as const,
    detail: (id: string) => ['places', 'places', 'detail', id] as const,
  },
  lists: {
    all: ['places', 'lists'] as const,
    detail: (id: string) => ['places', 'lists', 'detail', id] as const,
    containing: (placeId: string) => ['places', 'lists', 'containing', placeId] as const,
    invites: (listId: string) => ['places', 'lists', 'invites', listId] as const,
  },
  invites: {
    sent: ['places', 'invites', 'sent'] as const,
    received: (token?: string) =>
      token
        ? (['places', 'invites', 'received', token] as const)
        : (['places', 'invites', 'received'] as const),
  },
  visits: {
    all: ['places', 'visits', 'all'] as const,
    place: (placeId: string) => ['places', 'visits', 'place', placeId] as const,
    stats: (placeId: string) => ['places', 'visits', 'stats', placeId] as const,
  },
};

export { placesKeys };

function invalidatePlacesQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: placesKeys.places.all });
  void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
  void queryClient.invalidateQueries({ queryKey: ['places', 'lists', 'containing'] });
  void queryClient.invalidateQueries({ queryKey: ['places', 'lists', 'detail'] });
}

export function useSavedPlaces() {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.places.all,
    staleTime: 1000 * 15,
    queryFn: async () => (await client.api.places.$get()).json(),
  });
}

export function useSavedPlace(id: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.places.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => (await client.api.places[':id'].$get({ param: { id: id! } })).json(),
  });
}

export function useCreateSavedPlace() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceCreateInput) =>
      (await client.api.places.$post({ json: input })).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useUpdateSavedPlace(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceUpdateInput) =>
      (await client.api.places[':id'].$patch({ param: { id }, json: input })).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useDeleteSavedPlace(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await client.api.places[':id'].$delete({ param: { id } })).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useAddAnyPlaceToLists() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ placeId, listIds }: { placeId: string; listIds: string[] }) =>
      (
        await client.api.places[':id'].lists.$post({
          param: { id: placeId },
          json: { listIds } satisfies PlaceAddToListsInput,
        })
      ).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useAddPlaceToLists(placeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceAddToListsInput) =>
      (
        await client.api.places[':id'].lists.$post({
          param: { id: placeId },
          json: input,
        })
      ).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useRemoveAnyPlaceFromList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ placeId, listId }: { placeId: string; listId: string }) =>
      (
        await client.api.places[':id'].lists[':listId'].$delete({
          param: { id: placeId, listId },
        })
      ).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function useRemovePlaceFromList(placeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (listId: string) =>
      (
        await client.api.places[':id'].lists[':listId'].$delete({
          param: { id: placeId, listId },
        })
      ).json(),
    onSuccess: () => invalidatePlacesQueries(queryClient),
  });
}

export function usePlaceLists() {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.lists.all,
    staleTime: 1000 * 15,
    queryFn: async () => (await client.api.lists.$get()).json(),
  });
}

export function usePlaceList(id: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.lists.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => (await client.api.lists[':id'].$get({ param: { id: id! } })).json(),
  });
}

export function useCreatePlaceList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceListCreateInput) =>
      (await client.api.lists.$post({ json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
    },
  });
}

export function useUpdatePlaceList(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceListUpdateInput) =>
      (await client.api.lists[':id'].$patch({ param: { id }, json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.detail(id) });
      void queryClient.invalidateQueries({ queryKey: ['places', 'lists', 'containing'] });
    },
  });
}

export function useDeletePlaceList(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await client.api.lists[':id'].$delete({ param: { id } })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
    },
  });
}

export function useListsContainingPlace(placeId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.lists.containing(placeId ?? ''),
    enabled: Boolean(placeId),
    queryFn: async () =>
      (
        await client.api.lists.containing.$get({
          query: { placeId: placeId! },
        })
      ).json(),
  });
}

export function useRemovePlaceListCollaborator(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) =>
      (
        await client.api.lists[':id'].collaborators[':userId'].$delete({
          param: { id: listId, userId },
        })
      ).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.detail(listId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
    },
  });
}

export function useReceivedPlaceInvites(token?: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.invites.received(token),
    queryFn: async () =>
      (
        await client.api.lists.invites.received.$get({
          query: token ? { token } : {},
        })
      ).json(),
  });
}

export function useSentPlaceInvites() {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.invites.sent,
    queryFn: async () => (await client.api.lists.invites.sent.$get()).json(),
  });
}

export function useListInvites(listId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.lists.invites(listId ?? ''),
    enabled: Boolean(listId),
    queryFn: async () =>
      (await client.api.lists[':id'].invites.$get({ param: { id: listId! } })).json(),
  });
}

export function useCreatePlaceInvite(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateInviteInput) =>
      (await client.api.lists[':id'].invites.$post({ param: { id: listId }, json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.invites(listId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.detail(listId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.invites.sent });
    },
  });
}

export function useDeletePlaceInvite(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inviteId: string) =>
      (
        await client.api.lists[':id'].invites[':inviteId'].$delete({
          param: { id: listId, inviteId },
        })
      ).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.invites(listId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.invites.sent });
    },
  });
}

export function useAcceptPlaceInvite() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AcceptInviteInput) =>
      (await client.api.lists.invites.accept.$post({ json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.invites.sent });
      void queryClient.invalidateQueries({ queryKey: ['places', 'invites', 'received'] });
      void queryClient.invalidateQueries({ queryKey: placesKeys.lists.all });
    },
  });
}

export function useDeclinePlaceInvite() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AcceptInviteInput) =>
      (await client.api.lists.invites.decline.$post({ json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['places', 'invites', 'received'] });
      void queryClient.invalidateQueries({ queryKey: placesKeys.invites.sent });
    },
  });
}

export function useMyVisits() {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.visits.all,
    queryFn: async () => (await client.api.places.visits.$get({ query: {} })).json(),
  });
}

export function usePlaceVisits(placeId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.visits.place(placeId ?? ''),
    enabled: Boolean(placeId),
    queryFn: async () =>
      (await client.api.places[':id'].visits.$get({ param: { id: placeId! } })).json(),
  });
}

export function useVisitStats(placeId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: placesKeys.visits.stats(placeId ?? ''),
    enabled: Boolean(placeId),
    queryFn: async () =>
      (await client.api.places[':id']['visit-stats'].$get({ param: { id: placeId! } })).json(),
  });
}

export function useLogVisit(placeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LogVisitInput) =>
      (await client.api.places[':id'].visits.$post({ param: { id: placeId }, json: input })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: placesKeys.visits.place(placeId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.visits.stats(placeId) });
      void queryClient.invalidateQueries({ queryKey: placesKeys.visits.all });
    },
  });
}

export function useUpdateVisit() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ visitId, input }: { visitId: string; input: UpdateVisitInput }) =>
      (
        await client.api.places.visits[':visitId'].$patch({
          param: { visitId },
          json: input,
        })
      ).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['places', 'visits'] });
    },
  });
}

export function useDeleteVisit() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (visitId: string) =>
      (await client.api.places.visits[':visitId'].$delete({ param: { visitId } })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['places', 'visits'] });
    },
  });
}
