import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { collectionInvitesSchema } from './collections-schema';

export type InvitableRole = 'editor' | 'viewer';

export function useReceivedCollectionInvites() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.collaborationInvites.collections,
    queryFn: async () => {
      const response = await client.api.collections.invites.$get({ query: {} });
      return collectionInvitesSchema.parse(await response.json()).invites;
    },
  });
}

export function useAnswerCollectionInvite() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ accept, collectionId }: { accept: boolean; collectionId: string }) => {
      const invite = client.api.collections.invites[':collectionId'];
      if (accept) {
        await invite.accept.$post({ param: { collectionId } });
      } else {
        await invite.decline.$post({ param: { collectionId } });
      }
    },
    // Also after a failure: an invite taken back or answered elsewhere should leave the screen.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.collaborationInvites.collections });
      void queryClient.invalidateQueries({ queryKey: queryKeys.collections.pages });
    },
  });
}

function useRefreshPeople(collectionId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.collections.pages });
    return queryClient.invalidateQueries({ queryKey: queryKeys.collections.detail(collectionId) });
  };
}

export function useInviteMember(collectionId: string) {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (json: { email: string; role: InvitableRole }) => {
      await client.api.collections[':collectionId'].members.$post({
        param: { collectionId },
        json,
      });
    },
    onSuccess: useRefreshPeople(collectionId),
  });
}

export function useSetMemberRole(collectionId: string) {
  const client = useApiClient();
  return useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: InvitableRole }) => {
      await client.api.collections[':collectionId'].members[':memberId'].$patch({
        param: { collectionId, memberId },
        json: { role },
      });
    },
    onSuccess: useRefreshPeople(collectionId),
  });
}

/** Removes someone, or takes back an invite they have not answered. */
export function useRemoveMember(collectionId: string) {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (memberId: string) => {
      await client.api.collections[':collectionId'].members[':memberId'].$delete({
        param: { collectionId, memberId },
      });
    },
    onSuccess: useRefreshPeople(collectionId),
  });
}
