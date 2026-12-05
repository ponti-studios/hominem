import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import type { Query, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

import { storage } from '~/services/storage/mmkv';

const QUERY_CACHE_KEY = 'omiro-react-query-v3';

export function shouldPersistQuery(
  query: Pick<Query, 'queryKey'> & { state: Pick<Query['state'], 'status'> },
) {
  if (query.state.status !== 'success') {
    return false;
  }

  const [namespace] = query.queryKey;
  if (!['inbox', 'notes', 'chats', 'tasks'].includes(String(namespace))) {
    return false;
  }

  return true;
}

const queryStorage = {
  getItem: (key: string) => storage.getString(key) ?? null,
  removeItem: (key: string) => storage.remove(key),
  setItem: (key: string, value: string) => storage.set(key, value),
};

const queryPersister = createSyncStoragePersister({
  key: QUERY_CACHE_KEY,
  storage: queryStorage,
});

export const mobilePersistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  buster: QUERY_CACHE_KEY,
  dehydrateOptions: {
    shouldDehydrateQuery: shouldPersistQuery,
  },
  maxAge: 7 * 24 * 60 * 60_000,
  persister: queryPersister,
};

// A restored chat, or the list of them, can be older than the server: the app may have closed
// before the last reply or approval request reached storage. Show it, but fetch again.
export function refreshRestoredChats(queryClient: QueryClient) {
  // Not returned: the provider would hold every query back until the fetch finished.
  void queryClient.invalidateQueries({ queryKey: ['chats'] });
  void queryClient.invalidateQueries({ queryKey: ['inbox', 'pages'] });
}

export function clearPersistedQueryCache() {
  return queryPersister.removeClient();
}
