import * as Notifications from 'expo-notifications';

import type { BriefScheduler } from './morning-brief';
import { REMINDER_ACTION, REMINDER_CATEGORY } from './reminder-actions';
import type { ReminderScheduler } from './task-reminders';

const PREFIX = 'task-';
const BRIEF_PREFIX = 'brief-';

export async function hasNotificationPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) {
    return true;
  }
  if (!current.canAskAgain) {
    return false;
  }
  return (await Notifications.requestPermissionsAsync()).granted;
}

export const expoReminderScheduler: ReminderScheduler = {
  scheduled: async () => {
    const requests = await Notifications.getAllScheduledNotificationsAsync();
    return requests.flatMap((request) => {
      const at: unknown = request.content.data?.['at'];
      return request.identifier.startsWith(PREFIX) && typeof at === 'number'
        ? [
            {
              actionable: request.content.categoryIdentifier === REMINDER_CATEGORY,
              taskId: request.identifier.slice(PREFIX.length),
              at,
              title: request.content.title ?? '',
            },
          ]
        : [];
    });
  },
  schedule: async ({ taskId, title, at }) => {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${taskId}`,
      content: {
        categoryIdentifier: REMINDER_CATEGORY,
        data: { taskId, at: at.getTime() },
        title,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  },
  cancel: async (taskId) => {
    await Notifications.cancelScheduledNotificationAsync(`${PREFIX}${taskId}`);
  },
};

export const registerReminderActions = () =>
  Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
    {
      buttonTitle: 'Done',
      identifier: REMINDER_ACTION.complete,
      options: { opensAppToForeground: false },
    },
    {
      buttonTitle: 'In an hour',
      identifier: REMINDER_ACTION.snooze,
      options: { opensAppToForeground: false },
    },
  ]);

interface ReminderResponse {
  actionIdentifier: string;
  taskId: unknown;
  opensTasks: boolean;
}

export function onReminderResponse(listener: (response: ReminderResponse) => void) {
  const deliver = (response: Notifications.NotificationResponse) => {
    const { content, identifier } = response.notification.request;
    // Cleared so that remounting after the app lock does not open tasks a second time.
    Notifications.clearLastNotificationResponse();
    listener({
      actionIdentifier: response.actionIdentifier,
      opensTasks:
        response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER &&
        (identifier.startsWith(PREFIX) || identifier.startsWith(BRIEF_PREFIX)),
      taskId: content.data?.['taskId'],
    });
  };
  const launchResponse = Notifications.getLastNotificationResponse();
  if (launchResponse) {
    deliver(launchResponse);
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(deliver);
  return () => subscription.remove();
}

export const expoBriefScheduler: BriefScheduler = {
  scheduled: async () =>
    (await Notifications.getAllScheduledNotificationsAsync()).flatMap((request) =>
      request.identifier.startsWith(BRIEF_PREFIX)
        ? [request.identifier.slice(BRIEF_PREFIX.length)]
        : [],
    ),
  schedule: async ({ at, body, day, title }) => {
    await Notifications.scheduleNotificationAsync({
      identifier: `${BRIEF_PREFIX}${day}`,
      content: { body, title },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  },
  cancel: async (day) => {
    await Notifications.cancelScheduledNotificationAsync(`${BRIEF_PREFIX}${day}`);
  },
};
