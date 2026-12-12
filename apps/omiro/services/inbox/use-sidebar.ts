import { useApiClient } from '@hominem/rpc/react';
import type { InboxSidebarItem, InboxSidebarOutput } from '@hominem/rpc/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { inboxKeys } from '~/services/notes/query-keys';

export type SidebarItem = InboxSidebarItem;

const EMPTY: InboxSidebarOutput = { pinned: [], chats: [], notes: [] };

// What the sidebar lists: pinned chats and notes, then the newest unpinned chats and notes.
// Opening the sidebar refetches it, so it is never older than the last time you looked.
export function useSidebar({ enabled = true }: { enabled?: boolean } = {}) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: inboxKeys.sidebar(),
    enabled,
    staleTime: 0,
    queryFn: async (): Promise<InboxSidebarOutput> => {
      const res = await client.api.inbox.sidebar.$get();
      return res.json();
    },
  });
  return { ...(query.data ?? EMPTY), isLoading: query.isPending, refetch: query.refetch };
}

interface PinInput {
  kind: 'chat' | 'note';
  id: string;
  pinned: boolean;
}

// Pins or unpins a chat or note. The sidebar moves it at once and settles with the server after.
export function usePin() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['pinInboxItem'],
    mutationFn: async (input: PinInput) => {
      const res = await client.api.inbox.pin.$post({ json: input });
      return res.json();
    },
    onMutate: async ({ kind, id, pinned }) => {
      await queryClient.cancelQueries({ queryKey: inboxKeys.sidebar() });
      const previous = queryClient.getQueryData<InboxSidebarOutput>(inboxKeys.sidebar());
      if (previous) {
        const all = [...previous.pinned, ...previous.chats, ...previous.notes];
        const item = all.find((entry) => entry.kind === kind && entry.id === id);
        const others = (list: InboxSidebarOutput['pinned']) =>
          list.filter((entry) => !(entry.kind === kind && entry.id === id));
        queryClient.setQueryData<InboxSidebarOutput>(inboxKeys.sidebar(), {
          pinned: pinned && item ? [item, ...others(previous.pinned)] : others(previous.pinned),
          chats: others(previous.chats),
          notes: others(previous.notes),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(inboxKeys.sidebar(), context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxKeys.sidebar() }),
  });
}

// Whether this chat or note is pinned, from the sidebar's last read.
export function useIsPinned(kind: 'chat' | 'note', id: string): boolean {
  const queryClient = useQueryClient();
  const data = queryClient.getQueryData<InboxSidebarOutput>(inboxKeys.sidebar());
  return data?.pinned.some((entry) => entry.kind === kind && entry.id === id) ?? false;
}
