import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { normalizeChatTitle, updateChatTitleCaches } from './chat-title';

export function useRenameChat(chatId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const title = normalizeChatTitle(name);
      await client.api.chats[':id'].$patch({ param: { id: chatId }, json: { title } });
      return title;
    },
    onSuccess: (title) =>
      updateChatTitleCaches(queryClient, {
        chatId,
        title,
        updatedAt: new Date().toISOString(),
      }),
  });
}
