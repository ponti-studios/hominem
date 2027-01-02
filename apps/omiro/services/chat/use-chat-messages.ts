import { chatMessageToolCallsSchema, type ChatMessageItem } from '@hominem/chat';
import { useApiClient } from '@hominem/rpc/react';
import type { Chat, ChatMessageDto as RpcChatMessage } from '@hominem/rpc/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { chatKeys } from '../notes/query-keys';

export const CHAT_MESSAGES_LIMIT = 50;
const CHAT_EXPORT_PAGE_SIZE = 100;

export function toMessageOutput(message: RpcChatMessage): ChatMessageItem | null {
  if (message.role === 'tool') {
    return null;
  }

  const audioFile = message.files?.find((file) => file.type === 'audio');
  const images = (message.files ?? []).flatMap((file) =>
    file.type === 'image' && file.url ? [{ id: file.fileId ?? file.url, url: file.url }] : [],
  );

  const files = (message.files ?? []).flatMap((file) =>
    file.type === 'file' && file.url && /^https?:\/\//i.test(file.url)
      ? [{ id: file.fileId ?? file.url, name: file.filename ?? 'File', url: file.url }]
      : [],
  );

  return {
    id: message.id,
    renderKey: message.id,
    role: message.role,
    message: message.content,
    createdAt: message.createdAt,
    chatId: message.chatId,
    reasoning: message.reasoning,
    toolCalls: chatMessageToolCallsSchema.parse(message.toolCalls ?? null),
    isStreaming: false,
    audio:
      audioFile?.url && audioFile.mimeType
        ? { url: audioFile.url, mimeType: audioFile.mimeType }
        : null,
    ...(images.length > 0 ? { images } : {}),
    ...(files.length > 0 ? { files } : {}),
    ...(message.blocks?.length ? { blocks: message.blocks } : {}),
  };
}

export const useChatMessages = ({ chatId }: { chatId: string }) => {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery<ChatMessageItem[]>({
    queryKey: chatKeys.messages(chatId),
    queryFn: async () => {
      const res = await client.api.chats[':id'].messages.$get({
        param: { id: chatId },
        query: { limit: String(CHAT_MESSAGES_LIMIT) },
      });
      const messages = await res.json();
      // Counted here because tool messages are dropped from the list below.
      queryClient.setQueryData<boolean>(
        chatKeys.hasEarlier(chatId),
        messages.length === CHAT_MESSAGES_LIMIT,
      );

      return toMessageList(messages);
    },
    enabled: Boolean(chatId),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
};

export const useActiveChat = (chatId?: string | null) => {
  const client = useApiClient();
  const activeChatId = chatId ?? '';
  return useQuery<Chat | null>({
    queryKey: chatKeys.activeChat(activeChatId || null),
    queryFn: async () => {
      const res = await client.api.chats[':id'].$get({ param: { id: activeChatId } });
      const chat = await res.json();
      const { messages: _messages, ...chatRecord } = chat;
      return chatRecord;
    },
    enabled: Boolean(chatId),
  });
};

export function toMessageList(messages: RpcChatMessage[]): ChatMessageItem[] {
  return messages.flatMap((message) => {
    const output = toMessageOutput(message);
    return output ? [output] : [];
  });
}

interface ChatMessagesClient {
  api: {
    chats: {
      ':id': {
        messages: {
          $get: (input: {
            param: { id: string };
            query: { limit: string; offset: string };
          }) => Promise<{ ok: boolean; json(): Promise<RpcChatMessage[]> }>;
        };
      };
    };
  };
}

export async function fetchAllChatMessages(
  client: ChatMessagesClient,
  chatId: string,
): Promise<ChatMessageItem[]> {
  const loadPage = async (offset: number): Promise<ChatMessageItem[]> => {
    const res = await client.api.chats[':id'].messages.$get({
      param: { id: chatId },
      query: { limit: String(CHAT_EXPORT_PAGE_SIZE), offset: String(offset) },
    });
    if (!res.ok) {
      throw new Error('Could not load the chat history for export.');
    }
    const page = toMessageList(await res.json());
    if (page.length < CHAT_EXPORT_PAGE_SIZE) {
      return page;
    }
    const older = await loadPage(offset + CHAT_EXPORT_PAGE_SIZE);
    return [...older, ...page];
  };
  return loadPage(0);
}
