import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { PlaceListUpdateInput } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { placeInviteSchema, placeInvitesSchema, type PlaceInvite } from './places-schema';

export function useReceivedInvites() {
  const client = useApiClient();
  return useQuery<PlaceInvite[]>({
    queryKey: queryKeys.places.receivedInvites,
    queryFn: async () => {
      const response = await client.api.lists.invites.received.$get({ query: {} });
      return placeInvitesSchema.parse(await response.json());
    },
  });
}

/** Invites sent for one list. Only its owner may read them. */
export function useListInvites(listId: string, isOwner: boolean) {
  const client = useApiClient();
  return useQuery<PlaceInvite[]>({
    queryKey: queryKeys.places.listInvites(listId),
    enabled: isOwner,
    queryFn: async () => {
      const response = await client.api.lists[':id'].invites.$get({ param: { id: listId } });
      return placeInvitesSchema.parse(await response.json());
    },
  });
}

export function useAnswerInvite() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ accept, invite }: { accept: boolean; invite: PlaceInvite }) => {
      const json = { listId: invite.listId, token: invite.token };
      if (accept) {
        await client.api.lists.invites.accept.$post({ json });
      } else {
        await client.api.lists.invites.decline.$post({ json });
      }
    },
    // The joined list is waited for, so it can be opened as soon as this succeeds.
    onSuccess: async (_, { accept }) => {
      if (accept) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.places.lists });
      }
    },
    // Also after a failure: an invite taken back or answered elsewhere should leave the sheet.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.receivedInvites }),
  });
}

export function useCreateInvite(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (invitedUserEmail: string) => {
      const response = await client.api.lists[':id'].invites.$post({
        param: { id: listId },
        json: { invitedUserEmail },
      });
      return placeInviteSchema.parse(await response.json());
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.listInvites(listId) });
    },
  });
}

export function useRevokeInvite(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inviteId: string) => {
      await client.api.lists[':id'].invites[':inviteId'].$delete({
        param: { id: listId, inviteId },
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.places.listInvites(listId) }),
  });
}

export function useRemoveCollaborator(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await client.api.lists[':id'].collaborators[':userId'].$delete({
        param: { id: listId, userId },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.lists }),
  });
}

export function useUpdatePlaceList(listId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlaceListUpdateInput) => {
      await client.api.lists[':id'].$patch({ param: { id: listId }, json: input });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.places.lists }),
  });
}

export function useDeletePlaceList() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (listId: string) => {
      await client.api.lists[':id'].$delete({ param: { id: listId } });
    },
    // Not awaited, for the same reason as deleting a place: the open card closes first.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.places.lists });
    },
  });
}
