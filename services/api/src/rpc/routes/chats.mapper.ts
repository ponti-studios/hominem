import type { ChatMessageJsonObject, ChatMessageSnapshot, ChatSnapshot } from '@hominem/chat';
import { ChatGenerationRepository, ChatRepository, type ChatSourceRecord } from '@hominem/db/chats';
import { db } from '@hominem/db/core';

import { signFileUrl } from '../../application/file-urls';
import { toToolExchanges } from '../../chat/chat-transcript';

export function toChatDto(record: ChatSnapshot) {
  return {
    id: record.id,
    userId: record.userId,
    title: record.title,
    archivedAt: record.archivedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

// Swaps each attachment's persisted URL for a short-lived signed one.
export async function signMessageFiles(record: ChatMessageSnapshot): Promise<ChatMessageSnapshot> {
  if (!record.files) return record;
  const files = await Promise.all(
    record.files.map(async (file) => ({
      ...file,
      ...(file.url
        ? {
            url: await signFileUrl(file.url, {
              mimetype: file.mimeType,
              originalName: file.filename,
            }),
          }
        : {}),
    })),
  );
  return { ...record, files };
}

export async function toChatMessageDto(
  record: ChatMessageSnapshot,
  blocks?: ChatMessageJsonObject[],
  toolResults?: ReturnType<typeof toToolExchanges>[number]['result'][],
) {
  const { files } = await signMessageFiles(record);
  return {
    id: record.id,
    chatId: record.chatId,
    userId: record.userId,
    role: record.role,
    content: record.content,
    files,
    toolCalls: record.toolCalls,
    // Left out when there are none: generation events carry the same message without the key.
    ...(blocks ? { blocks } : {}),
    ...(toolResults?.length ? { toolResults } : {}),
    reasoning: record.reasoning,
    parentMessageId: record.parentMessageId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function toChatMessageDtos(
  records: ChatMessageSnapshot[],
  context: { chatId: string; ownerUserId: string },
) {
  const [blocks, events] = await Promise.all([
    ChatRepository.getMessageBlocks(
      db,
      records.map((record) => record.id),
    ),
    ChatGenerationRepository.listToolEventsByAssistantMessage(db, {
      ...context,
      assistantMessageIds: records
        .filter((record) => record.role === 'assistant')
        .map((record) => record.id),
    }),
  ]);
  return Promise.all(
    records.map((record) =>
      toChatMessageDto(
        record,
        blocks.get(record.id),
        toToolExchanges(events.get(record.id) ?? []).map((exchange) => exchange.result),
      ),
    ),
  );
}

export function toChatSourceDto(record: ChatSourceRecord) {
  return {
    id: record.id,
    chatId: record.chatId,
    noteId: record.noteId,
    title: record.title,
    addedByUserId: record.addedByUserId,
    createdAt: record.createdAt,
  };
}
