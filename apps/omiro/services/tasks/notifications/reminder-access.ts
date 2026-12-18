import type { StoredTask } from '../sync/task-mapping';
import { ensureNotificationPermission } from './expo-reminder-scheduler';
import { reminderTime } from './task-reminders';

const grantedListeners = new Set<() => void>();

export function onReminderAccessGranted(listener: () => void) {
  grantedListeners.add(listener);
  return () => {
    grantedListeners.delete(listener);
  };
}

export async function askForReminders(task: Pick<StoredTask, 'startAt' | 'dueAt'>) {
  const at = reminderTime(task);
  if (!at || at.getTime() <= Date.now()) {
    return;
  }
  try {
    if (await ensureNotificationPermission()) {
      grantedListeners.forEach((listener) => listener());
    }
  } catch {}
}
