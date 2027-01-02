import { http, HttpResponse } from 'msw';

import type { FinanceTransaction } from '~/services/finance/finance-schema';

import { checking, coffee, oldCard, payroll, savings } from '../fixtures/finance-ledger';
import { API, get } from './places-api';

/** The query string of every request for the transactions list. */
export const listQueries: URLSearchParams[] = [];

export const transactionPage = (
  data: FinanceTransaction[],
  {
    filteredCount = data.length,
    nextCursor = null,
  }: Partial<{
    filteredCount: number;
    nextCursor: string | null;
  }> = {},
) => ({ data, filteredCount, nextCursor, totalUserCount: filteredCount });

export const transactionList = (
  answer: (query: URLSearchParams) => ReturnType<typeof transactionPage>,
) =>
  http.get(`${API}/api/finance/transactions/list`, ({ request }) => {
    const { searchParams } = new URL(request.url);
    listQueries.push(searchParams);
    return HttpResponse.json(answer(searchParams));
  });

const post = (path: string, status = 200) =>
  http.post(`${API}/api/finance${path}`, () => HttpResponse.json({ id: 'new' }, { status }));

/** Refuses a write with the API's own reason. */
export const refuse = (path: string, message: string) =>
  http.post(`${API}/api/finance${path}`, () => HttpResponse.json({ message }, { status: 400 }));

export const ledgerHandlers = [
  get('/api/finance/accounts/all', { accounts: [savings, checking, oldCard] }),
  http.get(`${API}/api/finance/accounts/get`, ({ request }) => {
    const id = new URL(request.url).searchParams.get('id');
    const found = [checking, savings, oldCard].find((account) => account.id === id);
    return found ? HttpResponse.json(found) : HttpResponse.json({}, { status: 404 });
  }),
  get('/api/finance/ledger/accounts/:id', { balance: 1200, rows: [] }),
  get('/api/finance/ledger/transfers', { pairs: [] }),
  get('/api/finance/transactions/options', {
    categories: [
      { id: 'cat-dining', name: 'Dining' },
      { id: 'cat-income', name: 'Income' },
    ],
    tags: [
      { id: 'tag-trip', name: 'Trip' },
      { id: 'tag-work', name: 'Work' },
    ],
  }),
  get('/api/finance/rulings/current', {
    rulebook: { merchantRules: [{ category: 'Dining', merchant: 'Blue Bottle', tags: [] }] },
  }),
  get('/api/finance/categories/list', {
    categories: [
      { id: 'cat-dining', name: 'Dining', transactionCount: 4 },
      { id: 'cat-dining-2', name: 'dining', transactionCount: 1 },
      { id: 'cat-empty', name: 'Hobbies', transactionCount: 0 },
      { id: 'cat-none', name: 'Uncategorized', transactionCount: 9 },
    ],
  }),
  transactionList(() => transactionPage([coffee, payroll])),
  post('/accounts/create', 201),
  post('/accounts/update'),
  post('/accounts/delete'),
  post('/categories/create'),
  post('/categories/rename'),
  post('/categories/merge'),
  post('/categories/delete'),
  post('/ledger/adjustment'),
  post('/transactions/batch'),
  post('/transactions/create', 201),
  post('/transactions/update'),
  post('/transactions/transfer/pair'),
  post('/transactions/transfer/dismiss'),
  post('/transactions/transfer/restore'),
  post('/transactions/transfer/unlink'),
];
