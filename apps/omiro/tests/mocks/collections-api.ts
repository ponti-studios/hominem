import { http, HttpResponse } from 'msw';

import { inboxPage, makeCollection, makeItem, ownDetail } from '../fixtures/collections';
import { boroughMarket } from '../fixtures/places';
import { API, get } from './places-api';

export const page = (collections: object[], nextCursor: string | null = null) => ({
  collections,
  count: collections.length,
  nextCursor,
});

const member = ownDetail.members[0] ?? null;

export const collectionsHandlers = [
  get('/api/collections', page([makeCollection()])),
  get('/api/collections/invites', { count: 0, invites: [] }),
  get('/api/collections/membership', { count: 0, membership: [] }),
  get('/api/collections/:id', ownDetail),
  get('/api/inbox', inboxPage),
  get('/api/places', [boroughMarket]),
  http.post(`${API}/api/collections`, () =>
    HttpResponse.json({ collection: makeCollection({ id: 'col-2', itemCount: 0, name: 'Porto' }) }),
  ),
  http.patch(`${API}/api/collections/:id`, async ({ request }) =>
    HttpResponse.json({ collection: { ...makeCollection(), ...Object(await request.json()) } }),
  ),
  http.delete(`${API}/api/collections/:id`, () => HttpResponse.json({ deleted: true })),
  http.post(`${API}/api/collections/:id/leave`, () => HttpResponse.json({ left: true })),
  http.post(`${API}/api/collections/:id/items`, () =>
    HttpResponse.json({ item: makeItem() }, { status: 201 }),
  ),
  http.delete(`${API}/api/collections/:id/items/:type/:itemId`, () =>
    HttpResponse.json({ removed: true }),
  ),
  http.post(`${API}/api/collections/:id/members`, () => HttpResponse.json({ member })),
  http.patch(`${API}/api/collections/:id/members/:memberId`, () => HttpResponse.json({ member })),
  http.delete(`${API}/api/collections/:id/members/:memberId`, () =>
    HttpResponse.json({ removed: true }),
  ),
  http.post(`${API}/api/collections/invites/:id/accept`, () => HttpResponse.json({ member })),
  http.post(`${API}/api/collections/invites/:id/decline`, () =>
    HttpResponse.json({ removed: true }),
  ),
];
