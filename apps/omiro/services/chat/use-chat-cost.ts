import { useApiClient } from '@hominem/rpc/react';
import type { ChatsUsageOutput } from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';

import { chatKeys } from '~/services/notes/query-keys';

export function useChatCost(chatId: string) {
  const client = useApiClient();

  return useQuery<ChatsUsageOutput>({
    queryKey: chatKeys.cost(chatId),
    queryFn: async () => {
      const res = await client.api.chats[':id'].usage.$get({ param: { id: chatId } });
      return res.json();
    },
    enabled: Boolean(chatId),
  });
}
