import { z } from 'zod';

import { toPriority, type StoredTask } from './task-mapping';
import type { OutboxOp, OutboxPayload, TaskStore } from './task-store';

export type SqlValue = string | number | null;

export type SqlRow = Record<string, unknown>;

export interface SqliteDriver {
  exec(sql: string): void;
  run(sql: string, params?: SqlValue[]): { lastInsertRowId: number };
  all(sql: string, params?: SqlValue[]): SqlRow[];
}

const SCHEMA_VERSION = 2;

function text(row: SqlRow, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value : '';
}

function nullableText(row: SqlRow, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

function toTask(row: SqlRow): StoredTask {
  return {
    id: text(row, 'id'),
    title: text(row, 'title'),
    notes: nullableText(row, 'notes'),
    status: text(row, 'status') === 'completed' ? 'completed' : 'pending',
    completedAt: nullableText(row, 'completed_at'),
    priority: toPriority(row['priority']),
    startAt: nullableText(row, 'start_at'),
    endAt: nullableText(row, 'end_at'),
    durationMinutes: typeof row['duration_minutes'] === 'number' ? row['duration_minutes'] : null,
    dueAt: nullableText(row, 'due_at'),
    location: nullableText(row, 'location'),
    parentTaskId: nullableText(row, 'parent_task_id'),
    createdAt: nullableText(row, 'created_at'),
    updatedAt: nullableText(row, 'updated_at'),
    deletedAt: nullableText(row, 'deleted_at'),
  };
}

const nullableString = z.string().nullable();
const serverFieldsSchema = z.object({
  title: z.string(),
  description: nullableString,
  priority: z.enum(['high', 'medium', 'low']),
  dueAt: nullableString,
  scheduledStartAt: nullableString,
  scheduledEndAt: nullableString,
  durationMinutes: z.number().nullable(),
  location: nullableString,
});

// An edit made before an app update is still in the queue after it, so what older versions did not
// write has a default.
const payloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('create'),
    fields: serverFieldsSchema.extend({
      priority: serverFieldsSchema.shape.priority.default('medium'),
      durationMinutes: serverFieldsSchema.shape.durationMinutes.default(null),
    }),
    parentTaskId: z.string().nullable().default(null),
  }),
  z.object({ kind: z.literal('update'), fields: serverFieldsSchema.partial() }),
  z.object({ kind: z.literal('complete'), completed: z.boolean() }),
  z.object({ kind: z.literal('delete') }),
]);

function parsePayload(raw: string): OutboxPayload | null {
  try {
    return payloadSchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

function toOp(row: SqlRow): OutboxOp | null {
  const payload = parsePayload(text(row, 'payload'));
  const id = row['id'];
  if (!payload || typeof id !== 'number') {
    return null;
  }
  return {
    id,
    taskId: text(row, 'task_id'),
    payload,
    createdAt: text(row, 'created_at'),
    status: text(row, 'status') === 'failed' ? 'failed' : 'pending',
    failedReason: nullableText(row, 'failed_reason'),
  };
}

function migrate(db: SqliteDriver) {
  const [versionRow] = db.all('PRAGMA user_version');
  const version = Number(versionRow?.['user_version'] ?? 0);
  if (version >= SCHEMA_VERSION) {
    return;
  }
  if (version < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        notes TEXT,
        status TEXT NOT NULL,
        completed_at TEXT,
        start_at TEXT,
        due_at TEXT,
        location TEXT,
        created_at TEXT,
        updated_at TEXT,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS tasks_due_idx ON tasks (due_at);
      CREATE TABLE IF NOT EXISTS outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        failed_reason TEXT
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT
      );
    `);
  }
  // Version 1 kept a slot's end in due_at. Dropping the cursor pulls every task again, which fills in
  // the new columns and the real deadlines.
  db.exec(`
    BEGIN;
    ALTER TABLE tasks ADD COLUMN end_at TEXT;
    ALTER TABLE tasks ADD COLUMN duration_minutes INTEGER;
    ALTER TABLE tasks ADD COLUMN priority TEXT;
    ALTER TABLE tasks ADD COLUMN parent_task_id TEXT;
    UPDATE tasks SET end_at = due_at WHERE start_at IS NOT NULL;
    DELETE FROM meta WHERE key = 'cursor';
    PRAGMA user_version = ${SCHEMA_VERSION};
    COMMIT;
  `);
}

export function createSqliteTaskStore(db: SqliteDriver): TaskStore {
  migrate(db);

  return {
    listTasks: () =>
      db
        .all(
          'SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY COALESCE(start_at, due_at) IS NULL, COALESCE(start_at, due_at), created_at',
        )
        .map(toTask),
    getTask: (id) => {
      const [row] = db.all('SELECT * FROM tasks WHERE id = ?', [id]);
      return row ? toTask(row) : null;
    },
    putTask: (task) => {
      db.run(
        `INSERT OR REPLACE INTO tasks
          (id, title, notes, status, completed_at, priority, start_at, end_at, duration_minutes,
           due_at, location, parent_task_id, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          task.id,
          task.title,
          task.notes,
          task.status,
          task.completedAt,
          task.priority,
          task.startAt,
          task.endAt,
          task.durationMinutes,
          task.dueAt,
          task.location,
          task.parentTaskId,
          task.createdAt,
          task.updatedAt,
          task.deletedAt,
        ],
      );
    },
    removeTask: (id) => {
      db.run('DELETE FROM tasks WHERE id = ? OR parent_task_id = ?', [id, id]);
    },

    getCursor: () => {
      const [row] = db.all("SELECT value FROM meta WHERE key = 'cursor'");
      return row ? nullableText(row, 'value') : null;
    },
    setCursor: (cursor) => {
      db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('cursor', ?)", [cursor]);
    },

    enqueue: (taskId, payload) => {
      const createdAt = new Date().toISOString();
      const { lastInsertRowId } = db.run(
        'INSERT INTO outbox (task_id, payload, created_at) VALUES (?, ?, ?)',
        [taskId, JSON.stringify(payload), createdAt],
      );
      return {
        id: lastInsertRowId,
        taskId,
        payload,
        createdAt,
        status: 'pending',
        failedReason: null,
      };
    },
    listOps: () => db.all('SELECT * FROM outbox ORDER BY id ASC').flatMap((row) => toOp(row) ?? []),
    removeOp: (id) => {
      db.run('DELETE FROM outbox WHERE id = ?', [id]);
    },
    failOp: (id, reason) => {
      db.run("UPDATE outbox SET status = 'failed', failed_reason = ? WHERE id = ?", [reason, id]);
    },

    clear: () => {
      db.exec('DELETE FROM tasks; DELETE FROM outbox; DELETE FROM meta;');
    },
  };
}
