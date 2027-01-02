import type { ChatMessageItem } from '@hominem/chat';
import { useApiClient } from '@hominem/rpc/react';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { chatKeys } from '../notes/query-keys';
import { CHAT_MESSAGES_LIMIT, toMessageList } from './use-chat-messages';

interface Earlier {
  chatId: string;
  /** How many pages back from the latest one have been loaded. */
  pages: number;
  hasMore: boolean;
  messages: ChatMessageItem[];
}

const NO_IDS: ReadonlySet<string> = new Set();

/** Puts loaded history before the latest messages, which win wherever the two overlap. */
export function joinEarlierMessages(earlier: ChatMessageItem[], latest: ChatMessageItem[]) {
  const [first] = latest;
  if (!first || earlier.length === 0) {
    return latest;
  }
  const ids = new Set(latest.map((message) => message.id));
  const before = earlier.filter(
    (message) => !ids.has(message.id) && message.createdAt <= first.createdAt,
  );
  return before.length > 0 ? [...before, ...latest] : latest;
}

/** A chat opens with its latest messages; the rest are loaded a page at a time when asked for. */
export function useEarlierMessages(chatId: string, latest: ChatMessageItem[]) {
  const client = useApiClient();
  const { data: latestIsFull = false } = useQuery<boolean>({
    queryKey: chatKeys.hasEarlier(chatId),
    queryFn: skipToken,
  });
  const [state, setState] = useState<Earlier | null>(null);
  const loaded = state?.chatId === chatId ? state : null;

  const load = useMutation({
    mutationFn: async () => {
      const pages = (loaded?.pages ?? 0) + 1;
      const response = await client.api.chats[':id'].messages.$get({
        param: { id: chatId },
        query: {
          limit: String(CHAT_MESSAGES_LIMIT),
          offset: String(pages * CHAT_MESSAGES_LIMIT),
        },
      });
      const page = await response.json();
      return { hasMore: page.length === CHAT_MESSAGES_LIMIT, messages: toMessageList(page), pages };
    },
    onSuccess: ({ hasMore, messages, pages }) =>
      setState({
        chatId,
        hasMore,
        pages,
        // The latest messages are kept too, so none go missing once newer ones push them out of
        // the latest page.
        messages: joinEarlierMessages(
          messages,
          joinEarlierMessages(loaded?.messages ?? [], latest),
        ),
      }),
  });

  const history = loaded?.messages;
  const messages = useMemo(
    () => (history ? joinEarlierMessages(history, latest) : latest),
    [history, latest],
  );
  const ids = useMemo(
    () => (history ? new Set(history.map((message) => message.id)) : NO_IDS),
    [history],
  );
  return {
    hasMore: loaded?.hasMore ?? latestIsFull,
    /** Loaded as history, so they are not announced or animated as new messages. */
    ids,
    isLoading: load.isPending,
    load: load.mutateAsync,
    messages,
  };
}
