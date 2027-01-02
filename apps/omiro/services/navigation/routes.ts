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
export const ALL_TASKS_ROUTE = '/(protected)/(tabs)/tasks/all';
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

export const FINANCE_NEW_ACCOUNT_ROUTE = '/(protected)/finance/accounts/new';
export const FINANCE_TRANSFERS_ROUTE = '/(protected)/finance/transactions/transfers';
export const FINANCE_CATEGORIES_ROUTE = '/(protected)/finance/categories';

export const PLACES_ROUTE = '/(protected)/places';

export const CAREER_ROUTE = '/(protected)/career';
export const CAREER_APPLICATIONS_ROUTE = '/(protected)/career/applications';
export const CAREER_PROFILE_ROUTE = '/(protected)/career/profile';
export const CAREER_ABOUT_ROUTE = '/(protected)/career/profile/about';
export const CAREER_WORK_ROUTE = '/(protected)/career/work';
export const CAREER_PROJECTS_ROUTE = '/(protected)/career/projects';
export const CAREER_SKILLS_ROUTE = '/(protected)/career/skills';
export const CAREER_TESTIMONIALS_ROUTE = '/(protected)/career/testimonials';
export const CAREER_NEW_APPLICATION_ROUTE = '/(protected)/career/applications/new';
export const CAREER_RESUME_ROUTE = '/(protected)/career/resume';
export const COLLECTIONS_ROUTE = '/(protected)/collections';
export const SUGGESTIONS_ROUTE = '/(protected)/suggestions';
export const FINDINGS_ROUTE = '/(protected)/suggestions/findings';

export const BRAIN_DUMP_ROUTE = '/(protected)/brain-dump';

export function getHealthSymptomRoute(id: string) {
  return `/(protected)/health/symptoms/${encodeURIComponent(id)}`;
}

export function getFinanceAccountRoute(id: string) {
  return `/(protected)/finance/accounts/${encodeURIComponent(id)}`;
}

export function getCareerWorkRoute(id: string) {
  return `${CAREER_WORK_ROUTE}/${encodeURIComponent(id)}`;
}

export function getCareerProjectRoute(id: string) {
  return `${CAREER_PROJECTS_ROUTE}/${encodeURIComponent(id)}`;
}

const CAREER_EDITORS = {
  certification: '/(protected)/career/profile/certification',
  education: '/(protected)/career/profile/education',
  project: '/(protected)/career/projects/edit',
  skill: '/(protected)/career/skills/edit',
  testimonial: '/(protected)/career/testimonials/edit',
  work: '/(protected)/career/work/edit',
} as const;

/** With an id the editor changes that record; without one it makes a new one. */
export function getCareerEditorRoute(editor: keyof typeof CAREER_EDITORS, id?: string) {
  return id ? `${CAREER_EDITORS[editor]}?id=${encodeURIComponent(id)}` : CAREER_EDITORS[editor];
}

export function getCareerApplicationRoute(id: string, screen?: 'edit' | 'resume') {
  const route = `/(protected)/career/applications/${encodeURIComponent(id)}`;
  return screen ? `${route}/${screen}` : route;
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

/** The transactions list, opened with filters on it. */
export function getFinanceTransactionsRoute(filters: {
  account?: string;
  category?: string;
  from?: string;
  status?: 'uncategorized' | 'excluded';
  tag?: string;
  to?: string;
  type?: 'income' | 'expense' | 'transfer';
}) {
  const query = Object.entries(filters).map(
    ([key, value]) => `${key}=${encodeURIComponent(value)}`,
  );
  return `${FINANCE_TRANSACTIONS_ROUTE}?${query.join('&')}`;
}

export function getFinanceNewTransactionRoute(accountId?: string) {
  const route = `${FINANCE_TRANSACTIONS_ROUTE}/new`;
  return accountId ? `${route}?account=${encodeURIComponent(accountId)}` : route;
}

export function getPlaceRoute(id: string) {
  return `/(protected)/places/${encodeURIComponent(id)}`;
}

export function getCollectionRoute(id: string) {
  return `${COLLECTIONS_ROUTE}/${encodeURIComponent(id)}`;
}

export function getCollectionDetailsRoute(id: string) {
  return `${getCollectionRoute(id)}/details`;
}

export function getCollectionAddRoute(id: string) {
  return `${getCollectionRoute(id)}/add`;
}

export function getAddNoteToCollectionRoute(noteId: string) {
  return `/(protected)/add-to-collection?noteId=${encodeURIComponent(noteId)}`;
}

export function getFindingRoute(goalId: string) {
  return `/(protected)/suggestions/${encodeURIComponent(goalId)}`;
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

/** The native screen for a link to the web app, falling back to the closest screen that exists. */
export function getWebLinkRoute(link: string): string {
  const [path = '/'] = link.split(/[?#]/);
  const invite = /^\/share\/invite\/([^/]+)\/?$/.exec(path)?.[1];
  if (invite) {
    return `${PLACES_ROUTE}?invite=${invite}`;
  }
  const exact = getChatBlockRoute(path);
  if (exact) {
    return exact;
  }
  if (path.startsWith('/places')) {
    return PLACES_ROUTE;
  }
  if (path.startsWith('/finance')) {
    return FINANCE_ROUTE;
  }
  return path.startsWith('/tasks') ? TASKS_ROUTE : HOME_ROUTE;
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
