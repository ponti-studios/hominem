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
export const HEALTH_NEW_APPOINTMENT_ROUTE = '/(protected)/health/appointments/new';
export const HEALTH_MEDICATION_ROUTE = '/(protected)/health/medication';
export const HEALTH_KITCHEN_ROUTE = '/(protected)/health/kitchen';
export const HEALTH_BODY_ROUTE = '/(protected)/health/body';

export const FINANCE_ROUTE = '/(protected)/finance';
export const FINANCE_ACCOUNTS_ROUTE = '/(protected)/finance/accounts';
export const FINANCE_TRANSACTIONS_ROUTE = '/(protected)/finance/transactions';
export const FINANCE_ANALYTICS_ROUTE = '/(protected)/finance/analytics';
export const FINANCE_RUNWAY_ROUTE = '/(protected)/finance/runway';
export const FINANCE_PLANNER_ROUTE = '/(protected)/finance/planner';
export const FINANCE_BUDGETS_ROUTE = '/(protected)/finance/budgets';

export const PLACES_ROUTE = '/(protected)/places';

export function getHealthSymptomRoute(id: string) {
  return `/(protected)/health/symptoms/${encodeURIComponent(id)}`;
}

export function getFinanceAccountRoute(id: string) {
  return `/(protected)/finance/accounts/${encodeURIComponent(id)}`;
}

export function getFinanceTransactionRoute(id: string) {
  return `/(protected)/finance/transactions/${encodeURIComponent(id)}`;
}

/** `month` is YYYY-MM. */
export function getFinanceMonthRoute(month: string) {
  return `/(protected)/finance/analytics/${encodeURIComponent(month)}`;
}

/** One planned item, or a new one when there is no id. */
export function getFinancePlanItemRoute(id?: string) {
  const route = '/(protected)/finance/planner/item';
  return id ? `${route}?id=${encodeURIComponent(id)}` : route;
}

export function getPlaceRoute(id: string) {
  return `/(protected)/places/${encodeURIComponent(id)}`;
}

// Matching a UUID keeps web-only siblings such as /places/lists and /places/visits inert.
const PLACE_PATH = /^\/places\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/**
 * Maps an internal web path carried by a chat block to its native route.
 * Unknown paths return null so the row stays visible but non-interactive.
 */
export function getChatBlockRoute(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) {
    return null;
  }
  if (href === '/finance/accounts') {
    return FINANCE_ACCOUNTS_ROUTE;
  }
  if (href === '/places') {
    return PLACES_ROUTE;
  }
  const placeId = PLACE_PATH.exec(href)?.[1];
  if (placeId) {
    return getPlaceRoute(placeId);
  }
  const match = /^\/finance\/accounts\/([^/?#]+)\/?$/.exec(href);
  if (!match?.[1]) {
    return null;
  }
  try {
    return getFinanceAccountRoute(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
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
