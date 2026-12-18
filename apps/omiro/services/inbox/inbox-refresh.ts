import type { InboxStreamItem } from '@hominem/rpc/types';
import type { QueryClient } from '@tanstack/react-query';

import { inboxKeys } from '~/services/notes/query-keys';

import { removeInboxEntity } from './inbox-entities';

const INBOX_REFRESH_QUERY_KEYS = [inboxKeys.pages(), inboxKeys.sidebar()] as const;

export async function invalidateInboxQueries(queryClient: QueryClient) {
  await Promise.all(
    INBOX_REFRESH_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

interface InboxItemIdentity {
  kind: InboxStreamItem['kind'];
  entityId: string;
}

export function removeInboxStreamItem(queryClient: QueryClient, identity: InboxItemIdentity) {
  removeInboxEntity(queryClient, identity);

  void queryClient.invalidateQueries({ queryKey: inboxKeys.pages(), refetchType: 'none' });
  void queryClient.invalidateQueries({ queryKey: inboxKeys.sidebar(), refetchType: 'none' });
}
