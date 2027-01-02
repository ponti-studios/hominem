import type { QueryClient } from '@tanstack/react-query';

import { clearSavedPlans } from '~/services/finance/use-plan';
import { clearOutboxAccount } from '~/services/outbox/expo/outbox-session';
import { clearPersistedQueryCache } from '~/services/query-persistence';
import { LocalStore } from '~/services/storage/local-store';
import { clearSpotlight } from '~/services/system/spotlight';
import { clearTaskData } from '~/services/tasks/task-service-instance';

export async function clearLocalSessionState(queryClient: QueryClient, accountId?: string) {
  queryClient.clear();
  await clearPersistedQueryCache();
  await clearSavedPlans();
  if (accountId) {
    await clearOutboxAccount(accountId);
  }
  await LocalStore.clearAllData();
  clearTaskData();
  await clearSpotlight();
}
