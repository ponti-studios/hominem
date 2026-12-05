import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import {
  clearPersistedQueryCache,
  mobilePersistOptions,
  refreshRestoredChats,
  shouldPersistQuery,
} from '~/services/query-persistence';

const storage = vi.hoisted(() => ({
  getString: () => undefined,
  remove: vi.fn(),
  set: () => undefined,
}));

vi.mock('~/services/storage/mmkv', () => ({
  storage,
}));

function query(input: { data: unknown; key: readonly unknown[]; status?: 'pending' | 'success' }) {
  return {
    queryKey: input.key,
    state: { data: input.data, status: input.status ?? 'success' },
  };
}

describe('mobile query persistence', () => {
  it('uses the versioned cache buster and one-week expiry', () => {
    expect(mobilePersistOptions.buster).toBe('omiro-react-query-v3');
    expect(mobilePersistOptions.maxAge).toBe(7 * 24 * 60 * 60_000);
  });

  it('persists successful application data without client-only generation placeholders', () => {
    expect(shouldPersistQuery(query({ key: ['notes', 'detail', 'note-1'], data: {} }))).toBe(true);
    expect(shouldPersistQuery(query({ key: ['calendar', 'events'], data: {} }))).toBe(false);
    expect(
      shouldPersistQuery(
        query({
          key: ['chats', 'messages', 'chat-1'],
          data: [{ id: 'message-1', isStreaming: true }],
        }),
      ),
    ).toBe(true);
    expect(shouldPersistQuery(query({ key: ['notes'], data: {}, status: 'pending' }))).toBe(false);
  });

  it('treats restored chats as stale and leaves other restored data alone', () => {
    const client = new QueryClient();
    client.setQueryData(['chats', 'messages', 'chat-1'], []);
    client.setQueryData(['inbox', 'pages', { limit: 50 }], {});
    client.setQueryData(['notes', 'detail', 'note-1'], {});

    refreshRestoredChats(client);

    expect(client.getQueryState(['chats', 'messages', 'chat-1'])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['inbox', 'pages', { limit: 50 }])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['notes', 'detail', 'note-1'])?.isInvalidated).toBe(false);
    client.clear();
  });

  it('removes the complete persisted cache during a session reset', async () => {
    await clearPersistedQueryCache();
    expect(storage.remove).toHaveBeenCalledWith('omiro-react-query-v3');
  });
});
