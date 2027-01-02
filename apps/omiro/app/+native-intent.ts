import { WEB_BASE_URL } from '~/constants';
import {
  NEW_CHAT_ROUTE,
  SETTINGS_ROUTE,
  NOTES_ROUTE,
  TASKS_ROUTE,
  getContentRoute,
  getTimeBlockRoute,
  getWebLinkRoute,
} from '~/services/navigation/routes';

export function redirectSystemPath({
  path,
  initial: _initial,
}: {
  path: string;
  initial: boolean;
}): string {
  if (path.startsWith(`${WEB_BASE_URL}/`)) {
    return getWebLinkRoute(path.slice(WEB_BASE_URL.length));
  }
  const normalized = path.startsWith('/') ? path.slice(1) : path;

  if (normalized === 'note/add') {
    return NOTES_ROUTE;
  }

  if (normalized.startsWith('verify')) {
    return `/(auth)${normalized.slice('verify'.length)}`;
  }

  if (normalized.startsWith('time/unscheduled')) {
    return TASKS_ROUTE;
  }

  if (normalized === 'task/add' || normalized.startsWith('task?')) {
    const title = new URLSearchParams(normalized.split('?')[1] ?? '').get('add') ?? '';
    return `${TASKS_ROUTE}?add=${encodeURIComponent(title)}`;
  }

  const taskBlockMatch = normalized.match(/^time\/task\/([^?]+)/);
  if (taskBlockMatch) {
    return TASKS_ROUTE;
  }

  const eventBlockMatch = normalized.match(/^time\/event\/([^?]+)/);
  if (eventBlockMatch) {
    return getTimeBlockRoute('event', eventBlockMatch[1]);
  }

  const chatIdMatch = normalized.match(/^chat\/([^?]+)/);
  if (chatIdMatch) {
    return getContentRoute('chat', chatIdMatch[1]);
  }

  if (normalized.startsWith('chat')) {
    const seedParam = normalized.replace(/^chat\??/, '');
    return `${NEW_CHAT_ROUTE}${seedParam ? `?${seedParam}` : ''}`;
  }

  const notesIdMatch = normalized.match(/^notes\/(.+)/);
  if (notesIdMatch) {
    return getContentRoute('note', notesIdMatch[1]);
  }

  if (normalized === 'notes') {
    return NOTES_ROUTE;
  }

  const focusIdMatch = normalized.match(/^focus\/(.+)/);
  if (focusIdMatch) {
    return getContentRoute('note', focusIdMatch[1]);
  }

  if (normalized === 'focus') {
    return NOTES_ROUTE;
  }

  if (normalized.startsWith('account')) {
    return SETTINGS_ROUTE;
  }

  return path;
}
