import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useRouteLoaderData } from 'react-router';
import { z } from 'zod';

import type { loader as rootLoader } from '~/root';

const historyPageSchema = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string(), updatedAt: z.string().optional() })),
  nextCursor: z.string().nullable(),
});

export type ChatSummary = z.infer<typeof historyPageSchema>['items'][number];

type ChatShellValue = {
  list: ChatSummary[];
  loadingList: boolean;
  listError: boolean;
  query: string;
  setQuery: (query: string) => void;
  selected?: string;
  createdId?: string;
  newKey: number;
  selectChat: (id: string) => void;
  startNewChat: () => void;
  onAccepted: (id: string) => void;
  onRenamed: (id: string, title: string) => void;
  onDeleted: (id: string) => void;
  retryList: () => void;
};

const ChatShellContext = createContext<ChatShellValue | null>(null);

export function useChatShell() {
  return useContext(ChatShellContext);
}

/** Shared chat-history state for the app sidebar and the chat route. */
export function ChatShellProvider({ children }: { children: ReactNode }) {
  const root = useRouteLoaderData<typeof rootLoader>('root');
  const baseUrl = root?.apiBaseUrl ?? '';
  const [selected, setSelected] = useState<string>();
  const [createdId, setCreatedId] = useState<string>();
  const [newKey, setNewKey] = useState(0);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<ChatSummary[]>([]);
  const [listError, setListError] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingList(true);
      setListError(false);
      try {
        const items: ChatSummary[] = [];
        let cursor: string | null = null;
        do {
          const search = new URLSearchParams({ limit: '100' });
          if (cursor) search.set('cursor', cursor);
          const response = await fetch(`${baseUrl}/api/chats?${search}`, {
            credentials: 'include',
          });
          if (!response.ok) throw new Error(`Request failed (${response.status})`);
          const page = historyPageSchema.parse(await response.json());
          items.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor);
        if (!cancelled) setList(items);
      } catch {
        if (!cancelled) setListError(true);
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [baseUrl, revision]);

  const selectChat = useCallback((id: string) => {
    setSelected(id);
    setCreatedId(undefined);
  }, []);
  const startNewChat = useCallback(() => {
    setSelected(undefined);
    setCreatedId(undefined);
    setNewKey((value) => value + 1);
    setQuery('');
  }, []);
  const onAccepted = useCallback((id: string) => {
    setCreatedId(id);
    setRevision((value) => value + 1);
  }, []);
  const onRenamed = useCallback((id: string, title: string) => {
    setList((items) => items.map((chat) => (chat.id === id ? { ...chat, title } : chat)));
  }, []);
  const onDeleted = useCallback((id: string) => {
    setList((items) => items.filter((chat) => chat.id !== id));
    setSelected((current) => (current === id ? undefined : current));
    setCreatedId((current) => (current === id ? undefined : current));
    setNewKey((value) => value + 1);
  }, []);
  const retryList = useCallback(() => setRevision((value) => value + 1), []);
  const value = useMemo(
    () => ({
      list,
      loadingList,
      listError,
      query,
      setQuery,
      selected,
      createdId,
      newKey,
      selectChat,
      startNewChat,
      onAccepted,
      onRenamed,
      onDeleted,
      retryList,
    }),
    [
      list,
      loadingList,
      listError,
      query,
      selected,
      createdId,
      newKey,
      selectChat,
      startNewChat,
      onAccepted,
      onRenamed,
      onDeleted,
      retryList,
    ],
  );

  return <ChatShellContext.Provider value={value}>{children}</ChatShellContext.Provider>;
}
