import type { ServerTaskFields, StoredTask } from './task-mapping';

export type OutboxPayload =
  | { kind: 'create'; fields: ServerTaskFields; parentTaskId: string | null }
  | { kind: 'update'; fields: Partial<ServerTaskFields> }
  | { kind: 'complete'; completed: boolean }
  | { kind: 'delete' };

export interface OutboxOp {
  id: number;
  taskId: string;
  payload: OutboxPayload;
  createdAt: string;
  status: 'pending' | 'failed';
  failedReason: string | null;
}

export interface TaskStore {
  listTasks(): StoredTask[];
  getTask(id: string): StoredTask | null;
  putTask(task: StoredTask): void;
  /** Removes its subtasks too, as the server does. */
  removeTask(id: string): void;

  getCursor(): string | null;
  setCursor(cursor: string | null): void;

  enqueue(taskId: string, payload: OutboxPayload): OutboxOp;
  listOps(): OutboxOp[];
  removeOp(id: number): void;
  failOp(id: number, reason: string): void;

  clear(): void;
}
