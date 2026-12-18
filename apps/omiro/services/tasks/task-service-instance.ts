import { randomUUID } from 'expo-crypto';

import { openTasksDatabase } from './sync/expo-sqlite-driver';
import { createSqliteTaskStore } from './sync/sqlite-task-store';
import { createTaskService, type TaskService } from './sync/task-service';
import type { TaskSyncApi } from './sync/task-sync';

let service: TaskService | null = null;
let api: TaskSyncApi | null = null;
let clearStore: (() => void) | null = null;
const cleanups = new Set<() => void>();

export function onTaskDataCleared(cleanup: () => void) {
  cleanups.add(cleanup);
  return () => {
    cleanups.delete(cleanup);
  };
}

export function getTaskService(): TaskService {
  if (!service) {
    const store = createSqliteTaskStore(openTasksDatabase());
    clearStore = () => store.clear();
    service = createTaskService({
      store,
      getApi: () => api,
      newId: () => randomUUID(),
    });
  }
  return service;
}

export function setTaskSyncApi(next: TaskSyncApi | null) {
  api = next;
}

export function clearTaskData() {
  getTaskService();
  clearStore?.();
  cleanups.forEach((cleanup) => cleanup());
}
