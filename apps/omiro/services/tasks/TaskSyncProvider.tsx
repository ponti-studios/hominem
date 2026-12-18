import { useApiClient } from '@hominem/rpc/react';
import { focusManager, onlineManager, useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';

import { getRemindersImporter } from './import/reminders-importer-instance';
import { useTaskReminders } from './notifications/use-task-reminders';
import { taskKeys } from './query-keys';
import { createRpcTaskSyncApi } from './sync/rpc-task-sync-api';
import { getTaskService, setTaskSyncApi } from './task-service-instance';

export function TaskSyncProvider({ children }: { children: ReactNode }) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  useTaskReminders();

  useEffect(() => {
    const service = getTaskService();
    setTaskSyncApi(createRpcTaskSyncApi(client));

    const importer = getRemindersImporter();
    const stopChanges = service.subscribe(() => {
      void importer.settle().catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
    });
    const stopOnline = onlineManager.subscribe((online) => {
      if (online) {
        void service.sync();
      }
    });
    const stopFocus = focusManager.subscribe((focused) => {
      if (focused) {
        void service.sync();
      }
    });
    void service.sync();

    return () => {
      stopChanges();
      stopOnline();
      stopFocus();
      setTaskSyncApi(null);
    };
  }, [client, queryClient]);

  return children;
}
