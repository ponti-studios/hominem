import { describe, expect, it } from 'vitest';

import {
  ARCHIVED_CHATS_ROUTE,
  HOME_ROUTE,
  NEW_CHAT_ROUTE,
  CHAT_ROUTE,
  FINANCE_ACCOUNTS_ROUTE,
  FINANCE_TRANSACTIONS_ROUTE,
  NOTES_ROUTE,
  PLACES_ROUTE,
  SETTINGS_ROUTE,
  TASKS_ROUTE,
  getChatBlockRoute,
  getContentRoute,
  getFinanceAccountRoute,
  getFinanceMonthRoute,
  getFinancePlanItemRoute,
  getFinanceTransactionRoute,
  getFinanceNewTransactionRoute,
  getFinanceTransactionsRoute,
  getPlaceRoute,
  getTimeBlockRoute,
} from '~/services/navigation/routes';

describe('protected routes', () => {
  it('builds the canonical Chat, Notes, and Tasks routes', () => {
    expect(HOME_ROUTE).toBe('/(protected)');
    expect(NEW_CHAT_ROUTE).toBe('/(protected)/new-chat');
    expect(CHAT_ROUTE).toBe('/(protected)/(tabs)/chat');
    expect(NOTES_ROUTE).toBe('/(protected)/(tabs)/notes');
    expect(TASKS_ROUTE).toBe('/(protected)/(tabs)/tasks');
    expect(SETTINGS_ROUTE).toBe('/(protected)/settings');
    expect(ARCHIVED_CHATS_ROUTE).toBe('/(protected)/chats/archived');
    expect(getContentRoute('chat', 'chat-1')).toBe('/(protected)/chats/chat-1');
    expect(getContentRoute('note', 'note-1')).toBe('/(protected)/notes/note-1');
  });

  it('rejects an empty content id', () => {
    expect(() => getContentRoute('chat', '')).toThrow('Content route requires an id');
  });

  it('builds canonical Finance account routes and maps safe chat links', () => {
    expect(FINANCE_ACCOUNTS_ROUTE).toBe('/(protected)/finance/accounts');
    expect(getFinanceAccountRoute('acct 1')).toBe('/(protected)/finance/accounts/acct%201');
    expect(getChatBlockRoute('/finance/accounts')).toBe(FINANCE_ACCOUNTS_ROUTE);
    expect(getChatBlockRoute('/finance/accounts/acct-1')).toBe(
      '/(protected)/finance/accounts/acct-1',
    );
    expect(getChatBlockRoute('//evil.example/accounts')).toBeNull();
    expect(getChatBlockRoute('https://evil.example/accounts')).toBeNull();
  });

  it('builds the Finance routes other screens link to', () => {
    expect(FINANCE_TRANSACTIONS_ROUTE).toBe('/(protected)/finance/transactions');
    expect(getFinanceTransactionRoute('tx 1')).toBe('/(protected)/finance/transactions/tx%201');
    expect(getFinanceMonthRoute('2026-12')).toBe('/(protected)/finance/analytics/2026-12');
    expect(getFinancePlanItemRoute()).toBe('/(protected)/finance/planner/item');
    expect(getFinancePlanItemRoute('a b')).toBe('/(protected)/finance/planner/item?id=a%20b');
  });

  it('builds transaction routes with their filters', () => {
    expect(getFinanceTransactionRoute('tx 1')).toBe('/(protected)/finance/transactions/tx%201');
    expect(getFinanceTransactionsRoute({ category: 'Food & drink', type: 'expense' })).toBe(
      '/(protected)/finance/transactions?category=Food%20%26%20drink&type=expense',
    );
    expect(getFinanceNewTransactionRoute()).toBe('/(protected)/finance/transactions/new');
    expect(getFinanceNewTransactionRoute('a 1')).toBe(
      '/(protected)/finance/transactions/new?account=a%201',
    );
  });

  it('maps saved place links and leaves web-only Places pages inert', () => {
    const id = '01a254be-4cd2-7446-ac68-7d575a4e7501';
    expect(getPlaceRoute(id)).toBe(`/(protected)/places/${id}`);
    expect(getChatBlockRoute('/places')).toBe(PLACES_ROUTE);
    expect(getChatBlockRoute(`/places/${id}`)).toBe(`/(protected)/places/${id}`);
    expect(getChatBlockRoute('/places/lists')).toBeNull();
    expect(getChatBlockRoute('/places/visits')).toBeNull();
    expect(getChatBlockRoute(`/places/lists/${id}`)).toBeNull();
    expect(getChatBlockRoute('/places/place-1')).toBeNull();
  });

  it('builds canonical Time item routes', () => {
    expect(getTimeBlockRoute('task', 'task 1')).toBe('/(protected)/time/task/task%201');
    expect(getTimeBlockRoute('event', 'event-1')).toBe('/(protected)/time/event/event-1');
  });
});
