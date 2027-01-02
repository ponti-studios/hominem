import { queryKeys } from '@hominem/rpc/react';

export const inboxKeys = queryKeys.inbox;
export const noteKeys = queryKeys.notes;

export const chatKeys = {
  list: queryKeys.chats.list,
  page: queryKeys.chats.page,
  resumableChats: queryKeys.chats.sessions,
  archivedChats: queryKeys.chats.archived,
  messages: queryKeys.chats.messages,
  hasEarlier: queryKeys.chats.hasEarlier,
  messageSearch: queryKeys.chats.messageSearch,
  detail: queryKeys.chats.detail,
  activeChat: queryKeys.chats.active,
  sources: queryKeys.chats.sources,
  cost: queryKeys.chats.usage,
} as const;
