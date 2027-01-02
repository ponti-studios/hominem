import type { TaskChange } from '@hominem/rpc/types';

import { fromServerTask, type ServerTaskFields } from './task-mapping';
import type { OutboxOp, TaskStore } from './task-store';

export class TaskSyncHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'TaskSyncHttpError';
  }
}

export interface TaskChangesPage {
  tasks: TaskChange[];
  cursor: string | null;
  hasMore: boolean;
}

export interface TaskSyncApi {
  changes(since: string | null): Promise<TaskChangesPage>;
  create(id: string, fields: ServerTaskFields, parentTaskId: string | null): Promise<void>;
  update(id: string, fields: Partial<ServerTaskFields>): Promise<void>;
  complete(id: string, completed: boolean): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SyncResult {
  online: boolean;
  pushed: number;
  failed: number;
  pulled: number;
}

async function sendOp(api: TaskSyncApi, op: OutboxOp) {
  switch (op.payload.kind) {
    case 'create':
      return api.create(op.taskId, op.payload.fields, op.payload.parentTaskId);
    case 'update':
      return api.update(op.taskId, op.payload.fields);
    case 'complete':
      return api.complete(op.taskId, op.payload.completed);
    case 'delete':
      return api.remove(op.taskId);
  }
}

function parentOf(op: OutboxOp) {
  return op.payload.kind === 'create' ? op.payload.parentTaskId : null;
}

// A create only finds nothing when the task it belongs under was deleted somewhere else.
function isSatisfiedByNotFound(op: OutboxOp, error: TaskSyncHttpError) {
  return error.status === 404 && (op.payload.kind !== 'create' || parentOf(op) !== null);
}

async function push(api: TaskSyncApi, store: TaskStore) {
  const ops = store.listOps();
  const blocked = new Set<string>();
  const failedCount = () => store.listOps().filter((op) => op.status === 'failed').length;

  const pushNext = async (
    index: number,
    pushed: number,
  ): Promise<{ online: boolean; pushed: number; failed: number }> => {
    const op = ops[index];
    if (!op) {
      return { online: true, pushed, failed: failedCount() };
    }
    if (op.status === 'failed') {
      blocked.add(op.taskId);
      return pushNext(index + 1, pushed);
    }
    const parentId = parentOf(op);
    if (blocked.has(op.taskId) || (parentId !== null && blocked.has(parentId))) {
      blocked.add(op.taskId);
      return pushNext(index + 1, pushed);
    }
    try {
      await sendOp(api, op);
      store.removeOp(op.id);
      return pushNext(index + 1, pushed + 1);
    } catch (error) {
      if (!(error instanceof TaskSyncHttpError)) {
        return { online: false, pushed, failed: failedCount() };
      }
      if (isSatisfiedByNotFound(op, error)) {
        if (op.payload.kind === 'create') {
          store.removeTask(op.taskId);
        }
        store.removeOp(op.id);
        return pushNext(index + 1, pushed);
      }
      if (error.status >= 500 || error.status === 429) {
        return { online: false, pushed, failed: failedCount() };
      }
      store.failOp(op.id, error.message);
      blocked.add(op.taskId);
      return pushNext(index + 1, pushed);
    }
  };
  return pushNext(0, 0);
}

async function pull(api: TaskSyncApi, store: TaskStore) {
  let pulled = 0;
  for (;;) {
    const page = await api.changes(store.getCursor());
    const pendingTaskIds = new Set(store.listOps().map((op) => op.taskId));
    for (const record of page.tasks) {
      pulled += 1;
      if (pendingTaskIds.has(record.id)) {
        continue;
      }
      if (record.deletedAt) {
        store.removeTask(record.id);
      } else {
        store.putTask(fromServerTask(record));
      }
    }
    if (page.cursor) {
      store.setCursor(page.cursor);
    }
    if (!page.hasMore) {
      return pulled;
    }
  }
}

export async function syncTasks(api: TaskSyncApi, store: TaskStore): Promise<SyncResult> {
  const pushResult = await push(api, store);
  if (!pushResult.online) {
    return { ...pushResult, pulled: 0 };
  }
  try {
    return { ...pushResult, pulled: await pull(api, store) };
  } catch {
    return { ...pushResult, online: false, pulled: 0 };
  }
}
