import type { ChatMessageItem } from '@hominem/chat';
import { useEffect, useMemo } from 'react';

import { type LiveChat, retireLiveTurn, streamingIdFor, useLiveChat } from './live-turn-store';

export function deriveChatRows(persisted: ChatMessageItem[], live: LiveChat): ChatMessageItem[] {
  const { turn, keys } = live;
  if (!turn && keys.size === 0) {
    return persisted;
  }

  const persistedIds = new Set(persisted.map((message) => message.id));
  const streaming = turn?.reply === 'streaming' || turn?.reply === 'pending';
  const rows: ChatMessageItem[] = [];

  for (const message of persisted) {
    if (turn?.replacesMessageId === message.id) {
      continue;
    }
    if (streaming && message.role === 'assistant' && !turn.knownIds.has(message.id)) {
      continue;
    }
    const key = keys.get(message.id);
    rows.push(key && key !== message.renderKey ? { ...message, renderKey: key } : message);
  }

  if (turn?.user && !persistedIds.has(turn.user.id)) {
    const firstNew = rows.findIndex((row) => !turn.knownIds.has(row.id));
    rows.splice(firstNew === -1 ? rows.length : firstNew, 0, turn.user);
  }

  if (turn?.committed && !persistedIds.has(turn.committed.id)) {
    rows.push(turn.committed);
  }

  if (turn && streaming) {
    rows.push({
      id: streamingIdFor(turn.generationId),
      renderKey: streamingIdFor(turn.generationId),
      role: 'assistant',
      message: '',
      createdAt: turn.replyStartedAt,
      chatId: turn.user?.chatId ?? persisted[0]?.chatId ?? '',
      reasoning: null,
      toolCalls: null,
      isStreaming: true,
    });
  }

  return rows;
}

export function useChatRows(chatId: string, persisted: ChatMessageItem[]) {
  const live = useLiveChat(chatId);

  useEffect(() => {
    const { turn } = live;
    if (!turn || turn.reply === 'pending' || turn.reply === 'streaming') {
      return;
    }
    const ids = new Set(persisted.map((message) => message.id));
    const userCaughtUp = !turn.user || ids.has(turn.user.id);
    const replyCaughtUp = !turn.committed || ids.has(turn.committed.id);
    if (userCaughtUp && replyCaughtUp) {
      retireLiveTurn(chatId, turn.generationId);
    }
  }, [chatId, live, persisted]);

  return useMemo(() => deriveChatRows(persisted, live), [persisted, live]);
}
