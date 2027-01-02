import type { ReminderRecord, RemindersPermissionStatus } from '~/modules/reminders';

import type { NewTaskInput } from '../sync/task-service';
import type { OutboxOp } from '../sync/task-store';

export type ImportState = { kind: 'done' } | { kind: 'ask'; count: number | null };

interface RemindersSource {
  getPermission: () => Promise<RemindersPermissionStatus>;
  requestPermission: () => Promise<RemindersPermissionStatus>;
  listReminders: () => Promise<ReminderRecord[]>;
  deleteReminder: (id: string) => Promise<void>;
}

interface TaskSink {
  create: (input: NewTaskInput) => { id: string };
  outboxFor: (id: string) => OutboxOp[];
}

interface ImportStorage {
  get: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
}

interface PendingRemoval {
  reminderId: string;
  taskId: string;
}

const DECISION_KEY = 'tasks.import.decision';
const PENDING_KEY = 'tasks.import.pending';

function readPending(storage: ImportStorage): PendingRemoval[] {
  const raw = storage.get(PENDING_KEY);
  if (!raw) {
    return [];
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) {
      return [];
    }
    return value.flatMap((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null) {
        return [];
      }
      const reminderId: unknown = Reflect.get(entry, 'reminderId');
      const taskId: unknown = Reflect.get(entry, 'taskId');
      return typeof reminderId === 'string' && typeof taskId === 'string'
        ? [{ reminderId, taskId }]
        : [];
    });
  } catch {
    return [];
  }
}

const REMINDER_NOT_FOUND = 'REMINDER_NOT_FOUND';

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && Reflect.get(error, 'code') === REMINDER_NOT_FOUND
  );
}

export function createRemindersImporter({
  reminders,
  tasks,
  storage,
}: {
  reminders: RemindersSource;
  tasks: TaskSink;
  storage: ImportStorage;
}) {
  const writePending = (pending: PendingRemoval[]) =>
    storage.set(PENDING_KEY, JSON.stringify(pending));

  async function openReminders(): Promise<ReminderRecord[]> {
    const open = await reminders.listReminders();
    return open.filter((reminder) => reminder.status === 'pending');
  }

  return {
    async state(): Promise<ImportState> {
      if (storage.get(DECISION_KEY)) {
        return { kind: 'done' };
      }
      const permission = await reminders.getPermission();
      if (permission === 'denied') {
        return { kind: 'done' };
      }
      if (permission === 'notDetermined') {
        return { kind: 'ask', count: null };
      }
      const count = (await openReminders()).length;
      if (count === 0) {
        storage.set(DECISION_KEY, 'fresh');
        return { kind: 'done' };
      }
      return { kind: 'ask', count };
    },

    reset() {
      storage.remove(DECISION_KEY);
      storage.remove(PENDING_KEY);
    },

    startFresh() {
      storage.set(DECISION_KEY, 'fresh');
    },

    async importAll(): Promise<number> {
      const permission =
        (await reminders.getPermission()) === 'authorized'
          ? 'authorized'
          : await reminders.requestPermission();
      if (permission !== 'authorized') {
        return 0;
      }
      const open = await openReminders();
      const pending = readPending(storage);
      for (const reminder of open) {
        const task = tasks.create({
          title: reminder.title,
          notes: reminder.notes,
          startAt: reminder.startAt,
          // Apple's reminders have one range: a start before the due time is a slot ending then.
          endAt: reminder.dueAt,
          dueAt: reminder.dueAt,
          location: reminder.location,
        });
        pending.push({ reminderId: reminder.id, taskId: task.id });
        writePending(pending);
      }
      storage.set(DECISION_KEY, 'imported');
      return open.length;
    },

    async settle(): Promise<void> {
      const pending = readPending(storage);
      if (pending.length === 0 || (await reminders.getPermission()) !== 'authorized') {
        return;
      }
      const remaining: PendingRemoval[] = [];
      const settleEntry = async (index: number): Promise<void> => {
        const entry = pending[index];
        if (!entry) {
          return;
        }
        const ops = tasks.outboxFor(entry.taskId);
        if (ops.some((op) => op.status === 'failed')) {
          await settleEntry(index + 1);
          return;
        }
        if (ops.length > 0) {
          remaining.push(entry);
        } else {
          try {
            await reminders.deleteReminder(entry.reminderId);
          } catch (error) {
            if (!isNotFound(error)) {
              remaining.push(entry);
            }
          }
        }
        await settleEntry(index + 1);
      };
      await settleEntry(0);
      writePending(remaining);
    },
  };
}
