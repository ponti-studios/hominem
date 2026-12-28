import { ChatRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { NotFoundError } from '@hominem/db/errors';
import { runInTransaction } from '@hominem/db/transaction';
import { chatFileCleanupQueue } from '@hominem/queues';

import { toChatDto, toChatMessageDto, toChatMessageDtos, toChatSourceDto } from './chats.mapper';

async function enqueueChatFileCleanup(
  userId: string,
  chatId: string,
  messageId: string,
  fileIds: string[],
): Promise<void> {
  if (fileIds.length === 0) return;
  await chatFileCleanupQueue.add(
    'delete-chat-files',
    { userId, fileIds },
    {
      attempts: 5,
      backoff: { type: 'exponential', delay: 1_000 },
      jobId: `chat-file-cleanup:${chatId}:${messageId}`,
      removeOnComplete: true,
      removeOnFail: false,
    },
  );
}

export async function listChats(
  userId: string,
  query: {
    cursor?: string | undefined;
    includeArchived?: 'true' | 'false' | undefined;
    limit: number;
  },
) {
  const page = await ChatRepository.listForUser(db, userId, {
    cursor: query.cursor,
    includeArchived: query.includeArchived === 'true',
    limit: query.limit,
  });
  return { items: page.chats.map(toChatDto), nextCursor: page.nextCursor };
}

export async function createChat(userId: string, input: { title: string }) {
  const chat = await ChatRepository.create(db, { userId, title: input.title });
  return toChatDto(chat);
}

export async function getChat(userId: string, chatId: string) {
  // getOwnedWithMessages combines the ownership check and the messages
  // fetch into one query; null means the chat doesn't exist or isn't owned.
  const result = await ChatRepository.getOwnedWithMessages(db, chatId, userId, 100, 0);
  if (!result) throw new NotFoundError('Chat', { chatId });
  return {
    ...toChatDto(result.chat),
    messages: await toChatMessageDtos(result.messages, { chatId, ownerUserId: userId }),
  };
}

export async function updateChatTitle(
  userId: string,
  chatId: string,
  input: { title: string },
): Promise<void> {
  // updateTitle is ownership-scoped and throws NotFoundError itself.
  await ChatRepository.updateTitle(db, chatId, userId, input.title);
}

export async function archiveChat(userId: string, chatId: string) {
  // archive is ownership-scoped and throws NotFoundError itself.
  const archived = await ChatRepository.archive(db, chatId, userId);
  return toChatDto(archived);
}

export async function listChatMessages(
  userId: string,
  chatId: string,
  query: { limit?: string | undefined; offset?: string | undefined },
) {
  const limit = query.limit ? Number.parseInt(query.limit, 10) : 100;
  const offset = query.offset ? Number.parseInt(query.offset, 10) : 0;
  // getMessagesForOwner combines the ownership check and the fetch into
  // one query; null means the chat doesn't exist or isn't owned.
  const messages = await ChatRepository.getMessagesForOwner(db, chatId, userId, limit, offset);
  if (!messages) throw new NotFoundError('Chat', { chatId });
  return toChatMessageDtos(messages, { chatId, ownerUserId: userId });
}

export async function searchChatMessages(
  userId: string,
  chatId: string,
  query: string,
  limit: number,
) {
  const messages = await ChatRepository.searchMessagesForOwner(db, chatId, userId, query, limit);
  if (!messages) throw new NotFoundError('Chat', { chatId });
  return toChatMessageDtos(messages, { chatId, ownerUserId: userId });
}

export async function editChatMessage(
  userId: string,
  chatId: string,
  messageId: string,
  content: string,
) {
  const result = await ChatRepository.updateMessage(chatId, messageId, userId, content);
  await enqueueChatFileCleanup(userId, chatId, messageId, result.cleanupFileIds);
  return {
    ...(await toChatMessageDto(result.message)),
    deletedMessageIds: result.deletedMessageIds,
  };
}

export async function deleteChatMessage(userId: string, chatId: string, messageId: string) {
  // deleteUserMessageAndFollowing scopes its own lookup by authorUserid
  // and throws NotFoundError itself, so no separate ownership round trip
  // is needed.
  const result = await runInTransaction((trx) =>
    ChatRepository.deleteUserMessageAndFollowing(trx, chatId, messageId, userId),
  );
  await enqueueChatFileCleanup(userId, chatId, messageId, result.cleanupFileIds);
  return { deletedMessageIds: result.deletedMessageIds };
}

export async function listChatSources(userId: string, chatId: string) {
  // listChatSourcesForOwner combines the ownership check and the fetch
  // into one query; null means the chat doesn't exist or isn't owned.
  const sources = await ChatRepository.listChatSourcesForOwner(db, chatId, userId);
  if (!sources) throw new NotFoundError('Chat', { chatId });
  return sources.map(toChatSourceDto);
}

export async function addChatSource(userId: string, chatId: string, noteId: string) {
  await ChatRepository.getOwnedOrThrow(db, chatId, userId);
  const source = await ChatRepository.addChatSource(db, chatId, noteId, userId);
  return toChatSourceDto(source);
}

export async function removeChatSource(
  userId: string,
  chatId: string,
  noteId: string,
): Promise<boolean> {
  await ChatRepository.getOwnedOrThrow(db, chatId, userId);
  return ChatRepository.removeChatSource(db, chatId, noteId);
}
