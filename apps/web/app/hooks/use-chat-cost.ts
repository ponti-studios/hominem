import { useApiClient } from '@hominem/rpc/react';
import type { ChatsUsageOutput } from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';

import { throwIfFailed } from './use-tasks';

export const chatCostKey = (chatId: string, revision: number) =>
  ['chats', 'usage', chatId, revision] as const;

export function useChatCost(chatId: string | undefined, revision = 0) {
  const client = useApiClient();

  return useQuery<ChatsUsageOutput>({
    queryKey: chatCostKey(chatId ?? 'missing', revision),
    enabled: Boolean(chatId),
    staleTime: 1000 * 30,
    queryFn: async () => {
      const response = await client.api.chats[':id'].usage.$get({
        param: { id: chatId ?? '' },
      });
      await throwIfFailed(response, 'Conversation cost unavailable.');
      return response.json();
    },
  });
}
