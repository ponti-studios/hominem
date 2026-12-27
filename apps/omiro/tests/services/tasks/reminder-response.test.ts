import { beforeEach, describe, expect, it, vi } from 'vitest';

import { onReminderResponse } from '~/services/tasks/notifications/expo-reminder-scheduler';

const notifications = vi.hoisted(() => ({
  DEFAULT_ACTION_IDENTIFIER: 'tap',
  addNotificationResponseReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
  clearLastNotificationResponse: vi.fn(),
  getLastNotificationResponse: vi.fn(),
}));

vi.mock('expo-notifications', () => notifications);

const response = (identifier: string, actionIdentifier = 'tap') => ({
  actionIdentifier,
  notification: { request: { identifier, content: { data: {} } } },
});

function opensTasks(identifier: string, actionIdentifier?: string) {
  notifications.getLastNotificationResponse.mockReturnValue(response(identifier, actionIdentifier));
  const listener = vi.fn();
  onReminderResponse(listener);
  return listener.mock.calls[0]?.[0].opensTasks;
}

describe('onReminderResponse', () => {
  beforeEach(() => vi.clearAllMocks());

  it('opens tasks when a task reminder or the morning brief is tapped', () => {
    expect(opensTasks('task-t1')).toBe(true);
    expect(opensTasks('brief-2026-12-27')).toBe(true);
  });

  it('stays put for the Done and snooze buttons and for other notifications', () => {
    expect(opensTasks('task-t1', 'complete')).toBe(false);
    expect(opensTasks('task-t1', 'snooze')).toBe(false);
    expect(opensTasks('something-else')).toBe(false);
  });

  it('forgets a tap once it is handled', () => {
    opensTasks('task-t1');
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledOnce();
  });
});
