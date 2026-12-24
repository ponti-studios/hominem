import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { InboxSidebarOutput } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { throwIfFailed } from './use-tasks';

const inboxSidebarKey = queryKeys.inbox.sidebar();

export function usePinnedChatIds() {
  const client = useApiClient();
  const query = useQuery<InboxSidebarOutput>({
    queryKey: inboxSidebarKey,
    staleTime: 1000 * 30,
    queryFn: async () => {
      const response = await client.api.inbox.sidebar.$get();
      await throwIfFailed(response, 'Pinned chats unavailable.');
      return response.json();
    },
  });

  return {
    pinnedIds: (query.data?.pinned ?? [])
      .filter((item) => item.kind === 'chat')
      .map((item) => item.id),
    isLoading: query.isPending,
  };
}

export type PinChatInput = {
  id: string;
  title: string;
  updatedAt?: string;
  pinned: boolean;
};

export function usePinChat() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, pinned }: PinChatInput) => {
      const response = await client.api.inbox.pin.$post({
        json: { kind: 'chat', id, pinned },
      });
      await throwIfFailed(
        response,
        pinned ? 'Could not pin conversation.' : 'Could not unpin conversation.',
      );
      return response.json();
    },
    onMutate: async ({ id, title, updatedAt, pinned }) => {
      await queryClient.cancelQueries({ queryKey: inboxSidebarKey });
      const previous = queryClient.getQueryData<InboxSidebarOutput>(inboxSidebarKey);
      if (!previous) {
        return { previous };
      }

      const isTarget = (item: InboxSidebarOutput['pinned'][number]) =>
        item.kind === 'chat' && item.id === id;
      const existing =
        previous.pinned.find(isTarget) ??
        previous.chats.find((item) => item.kind === 'chat' && item.id === id);
      const item = existing ?? {
        kind: 'chat' as const,
        id,
        title,
        updatedAt: updatedAt ?? new Date().toISOString(),
      };
      const withoutTarget = <T extends InboxSidebarOutput['pinned'][number]>(items: T[]) =>
        items.filter((entry) => !isTarget(entry));

      queryClient.setQueryData<InboxSidebarOutput>(inboxSidebarKey, {
        pinned: pinned ? [item, ...withoutTarget(previous.pinned)] : withoutTarget(previous.pinned),
        chats: withoutTarget(previous.chats),
        notes: previous.notes,
      });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(inboxSidebarKey, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxSidebarKey }),
  });
}
