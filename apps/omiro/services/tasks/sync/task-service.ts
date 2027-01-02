import type { TaskPriority } from '../task-types';
import {
  changedServerFields,
  toServerFields,
  withWholeSlot,
  type StoredTask,
} from './task-mapping';
import type { OutboxOp, TaskStore } from './task-store';
import { syncTasks, type SyncResult, type TaskSyncApi } from './task-sync';

export interface NewTaskInput {
  title: string;
  notes?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  durationMinutes?: number | null;
  dueAt?: string | null;
  location?: string | null;
  parentTaskId?: string | null;
}

export type TaskPatch = Partial<Omit<NewTaskInput, 'parentTaskId'> & { priority: TaskPriority }>;

interface TaskServiceOptions {
  store: TaskStore;
  getApi: () => TaskSyncApi | null;
  newId: () => string;
  now?: () => Date;
}

export interface TaskService {
  list(): StoredTask[];
  get(id: string): StoredTask | null;
  create(input: NewTaskInput): StoredTask;
  update(id: string, patch: TaskPatch): StoredTask;
  complete(id: string, completed: boolean): StoredTask;
  remove(id: string): void;
  sync(): Promise<SyncResult | null>;
  failedCount(): number;
  outboxFor(id: string): OutboxOp[];
  subscribe(listener: () => void): () => void;
}

export function createTaskService({
  store,
  getApi,
  newId,
  now = () => new Date(),
}: TaskServiceOptions): TaskService {
  const listeners = new Set<() => void>();
  let inFlight: Promise<SyncResult | null> | null = null;
  let resync = false;

  const notify = () => listeners.forEach((listener) => listener());

  function sync(): Promise<SyncResult | null> {
    const api = getApi();
    if (!api) {
      return Promise.resolve(null);
    }
    if (inFlight) {
      resync = true;
      return inFlight;
    }
    inFlight = (async () => {
      try {
        let result = await syncTasks(api, store);
        while (resync) {
          resync = false;
          result = await syncTasks(api, store);
        }
        return result;
      } finally {
        inFlight = null;
        resync = false;
        notify();
      }
    })();
    return inFlight;
  }

  function requireTask(id: string) {
    const task = store.getTask(id);
    if (!task || task.deletedAt) {
      throw new Error(`Task ${id} not found`);
    }
    return task;
  }

  function changed() {
    notify();
    void sync();
  }

  return {
    list: () => store.listTasks(),
    get: (id) => {
      const task = store.getTask(id);
      return task && !task.deletedAt ? task : null;
    },
    create: (input) => {
      const task: StoredTask = withWholeSlot({
        id: newId(),
        title: input.title.trim(),
        notes: input.notes ?? null,
        status: 'pending',
        completedAt: null,
        priority: 'medium',
        startAt: input.startAt ?? null,
        endAt: input.endAt ?? null,
        durationMinutes: input.durationMinutes ?? null,
        dueAt: input.dueAt ?? null,
        location: input.location ?? null,
        parentTaskId: input.parentTaskId ?? null,
        createdAt: now().toISOString(),
        updatedAt: null,
        deletedAt: null,
      });
      store.putTask(task);
      store.enqueue(task.id, {
        kind: 'create',
        fields: toServerFields(task),
        parentTaskId: task.parentTaskId,
      });
      changed();
      return task;
    },
    update: (id, patch) => {
      const current = requireTask(id);
      const next: StoredTask = withWholeSlot({ ...current, ...patch });
      const fields = changedServerFields(current, next);
      if (Object.keys(fields).length === 0) {
        return current;
      }
      store.putTask(next);
      store.enqueue(id, { kind: 'update', fields });
      changed();
      return next;
    },
    complete: (id, completed) => {
      const current = requireTask(id);
      const next: StoredTask = {
        ...current,
        status: completed ? 'completed' : 'pending',
        completedAt: completed ? now().toISOString() : null,
      };
      store.putTask(next);
      store.enqueue(id, { kind: 'complete', completed });
      changed();
      return next;
    },
    remove: (id) => {
      requireTask(id);
      store.removeTask(id);
      store.enqueue(id, { kind: 'delete' });
      changed();
    },
    sync,
    outboxFor: (id) => store.listOps().filter((op) => op.taskId === id),
    failedCount: () => store.listOps().filter((op) => op.status === 'failed').length,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
