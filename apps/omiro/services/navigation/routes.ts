export type ContentKind = 'chat' | 'note';

export interface ResumeTarget {
  kind: ContentKind;
  id: string;
  title: string | null;
  updatedAt: string | null;
}

export interface LastThread {
  kind: ContentKind;
  id: string;
}

export const HOME_ROUTE = '/(protected)';
export const NEW_CHAT_ROUTE = '/(protected)/new-chat';
export const NEW_NOTE_ROUTE = '/(protected)/notes/new';
export const CHAT_ROUTE = '/(protected)/(tabs)/chat';
export const NOTES_ROUTE = '/(protected)/(tabs)/notes';
export const TASKS_ROUTE = '/(protected)/(tabs)/tasks';
export const SETTINGS_ROUTE = '/(protected)/settings';
export const ARCHIVED_CHATS_ROUTE = '/(protected)/chats/archived';

export const HEALTH_ROUTE = '/(protected)/health';
export const HEALTH_SYMPTOMS_ROUTE = '/(protected)/health/symptoms';
export const HEALTH_APPOINTMENTS_ROUTE = '/(protected)/health/appointments';
export const HEALTH_NEW_APPOINTMENT_ROUTE = '/(protected)/health/appointments/new';
export const HEALTH_LEARN_ROUTE = '/(protected)/health/learn';
export const HEALTH_TOOLS_ROUTE = '/(protected)/health/tools';
export const HEALTH_HOSPITALS_ROUTE = '/(protected)/health/tools/hospitals';
export const HEALTH_MEDICATION_ROUTE = '/(protected)/health/tools/medication';
export const HEALTH_MEDICARE_ROUTE = '/(protected)/health/tools/medicare';
export const HEALTH_KITCHEN_ROUTE = '/(protected)/health/kitchen';

export function getHealthSymptomRoute(id: string) {
  return `/(protected)/health/symptoms/${encodeURIComponent(id)}`;
}

export type TimeBlockSource = 'task' | 'event';

export function getTimeBlockRoute(source: TimeBlockSource, id: string) {
  return `/(protected)/time/${source}/${encodeURIComponent(id)}`;
}

export function getContentRoute(kind: ContentKind, id: string) {
  if (!id) {
    throw new Error('Content route requires an id');
  }

  return kind === 'chat'
    ? `/(protected)/chats/${encodeURIComponent(id)}`
    : `/(protected)/notes/${encodeURIComponent(id)}`;
}
