import { queryKeys } from '@hominem/rpc';
import { CHAT_TITLE_MAX_LENGTH } from '@hominem/rpc/types';
import type { Chat, SessionSource } from '@hominem/rpc/types';
import type { QueryClient } from '@tanstack/react-query';

import { patchInboxEntity } from '~/services/inbox/inbox-entities';
import { invalidateInboxQueries } from '~/services/inbox/inbox-refresh';

export const DEFAULT_CHAT_TITLE = 'New conversation';

function normalizeWhitespace(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeChatTitle(value: string) {
  return normalizeWhitespace(value).slice(0, CHAT_TITLE_MAX_LENGTH) || DEFAULT_CHAT_TITLE;
}

export function isDefaultChatTitle(title?: string | null) {
  return normalizeWhitespace(title ?? '') === DEFAULT_CHAT_TITLE;
}

export function getChatTitle(title: string | null | undefined, source: SessionSource) {
  const customTitle = normalizeWhitespace(title ?? '');

  if (customTitle && !isDefaultChatTitle(customTitle)) {
    return normalizeChatTitle(customTitle);
  }

  if (source.kind === 'artifact') {
    return normalizeChatTitle(source.title) || DEFAULT_CHAT_TITLE;
  }

  if (source.kind === 'capture') {
    return normalizeChatTitle(source.preview) || DEFAULT_CHAT_TITLE;
  }

  return DEFAULT_CHAT_TITLE;
}

export function updateChatTitleCaches(
  queryClient: QueryClient,
  input: { chatId: string; title: string; updatedAt?: string },
) {
  const { chatId, title, updatedAt } = input;

  queryClient.setQueriesData<Chat | null>({ queryKey: queryKeys.chats.details }, (currentChat) =>
    currentChat?.id === chatId
      ? { ...currentChat, title, ...(updatedAt ? { updatedAt } : null) }
      : currentChat,
  );
  patchInboxEntity(queryClient, { kind: 'chat', entityId: chatId }, { title, updatedAt });
  invalidateInboxQueries(queryClient).catch(() => undefined);
}
