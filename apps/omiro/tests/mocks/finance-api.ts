import { http, HttpResponse } from 'msw';

import {
  accountList,
  affordabilityContext,
  budgetList,
  monthlyStats,
  runwayForecast,
  seriesPoint,
  transactionList,
} from '../fixtures/finance';
import { API, get } from './places-api';

const SERIES_PATH = '/api/finance/analyze/spending-time-series';

/** Answers with one currency's amounts when asked for it, the way the API does. */
export const spendingSeries = (
  data: Record<string, ReturnType<typeof seriesPoint>[]>,
  onQuery?: (query: URLSearchParams) => void,
) =>
  http.get(`${API}${SERIES_PATH}`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    onQuery?.(query);
    const currency = query.get('currency');
    return HttpResponse.json({
      currencyCodes: Object.keys(data),
      data: currency ? (data[currency] ?? []) : Object.values(data).flat(),
    });
  });

export const seriesFailure = () => get(SERIES_PATH, { message: 'down' }, 500);

const done = () => HttpResponse.json({ success: true });

export const financeHandlers = [
  get('/api/finance/accounts/list', accountList),
  get('/api/finance/transactions/list', transactionList),
  get('/api/finance/budget/list', budgetList),
  get('/api/finance/ledger/runway', runwayForecast),
  get('/api/finance/affordability/context', affordabilityContext),
  get('/api/finance/analyze/monthly-stats', monthlyStats),
  get('/api/finance/tags/list', [{ color: null, id: 'tag-1', name: 'Food', userId: 'user-1' }]),
  get('/api/finance/analyze/tag-breakdown', {
    averagePerDay: 1,
    breakdown: [
      { amount: 900, currencyCode: 'USD', percentage: 60, tag: '(untagged)', transactionCount: 9 },
      { amount: 600, currencyCode: 'USD', percentage: 40, tag: 'Food', transactionCount: 1 },
    ],
    currencyCode: 'USD',
    totalsByCurrency: [],
    totalSpending: 1500,
    warnings: [],
  }),
  get('/api/finance/analyze/top-merchants', {
    currencyCode: 'USD',
    merchants: [
      { currencyCode: 'USD', name: 'Green Grocer', totalSpent: 320, transactionCount: 4 },
    ],
    warnings: [],
  }),
  spendingSeries({ USD: [seriesPoint('2026-12-01', 100, 3200)] }),
  http.post(`${API}/api/finance/runway/settings/currency`, done),
  http.post(`${API}/api/finance/runway/settings/budget`, done),
  http.post(`${API}/api/finance/runway/settings/budget/delete`, done),
];
