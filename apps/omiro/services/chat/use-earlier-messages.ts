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

/**
 * What newer messages pushed off the front of the latest page. Anything missing from further along was
 * deleted or replaced, and must not come back.
 */
function pushedOut(previous: ChatMessageItem[], latest: ChatMessageItem[]) {
  const [first] = latest;
  if (!first) {
    return [];
  }
  const ids = new Set(latest.map((message) => message.id));
  return previous.filter((message) => !ids.has(message.id) && message.createdAt < first.createdAt);
}

function append(history: ChatMessageItem[], more: ChatMessageItem[]) {
  const ids = new Set(history.map((message) => message.id));
  return [...history, ...more.filter((message) => !ids.has(message.id))];
}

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

  const [seen, setSeen] = useState({ chatId, latest });
  const latestChanged =
    seen.latest.length !== latest.length ||
    seen.latest.some((message, index) => message.id !== latest[index]?.id);
  if (seen.chatId !== chatId || latestChanged) {
    setSeen({ chatId, latest });
    const left = seen.chatId === chatId ? pushedOut(seen.latest, latest) : [];
    if (loaded && left.length > 0) {
      setState({ ...loaded, messages: append(loaded.messages, left) });
    }
  }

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
      setState((current) => ({
        chatId,
        hasMore,
        pages,
        // New messages shift the pages, so one page can overlap what is already here.
        messages: append(messages, current?.chatId === chatId ? current.messages : []),
      })),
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
