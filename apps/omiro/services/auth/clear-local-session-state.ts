import type { QueryClient } from '@tanstack/react-query';

import { clearPersistedQueryCache } from '~/services/query-persistence';
import { LocalStore } from '~/services/storage/local-store';
import { clearSpotlight } from '~/services/system/spotlight';
import { clearTaskData } from '~/services/tasks/task-service-instance';

export async function clearLocalSessionState(queryClient: QueryClient) {
  queryClient.clear();
  await clearPersistedQueryCache();
  await LocalStore.clearAllData();
  clearTaskData();
  await clearSpotlight();
}
