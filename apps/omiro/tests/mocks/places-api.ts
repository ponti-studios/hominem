import { http, HttpResponse } from 'msw';

import {
  boroughMarket,
  ownList,
  pendingInvite,
  pastVisits,
  sharedList,
  visit,
} from '../fixtures/places';
import { API, get } from './api-server';

export { API, get, requests, server } from './api-server';

export const placesHandlers = [
  get('/api/places', [boroughMarket]),
  get('/api/lists', [sharedList, ownList]),
  get('/api/lists/invites/received', []),
  get('/api/lists/:id/invites', [pendingInvite]),
  get('/api/places/visits', pastVisits),
  get(`/api/places/${boroughMarket.id}`, boroughMarket),
  http.delete(`${API}/api/places/:id/lists/:listId`, () => HttpResponse.json({ success: true })),
  get('/api/places/:id/visits', []),
  get('/api/places/place-9', { ...boroughMarket, id: 'place-9', userId: 'user-2' }),
  http.post(`${API}/api/places`, () => HttpResponse.json(boroughMarket, { status: 201 })),
  http.post(`${API}/api/places/:id/visits`, () => HttpResponse.json({}, { status: 201 })),
  http.post(`${API}/api/places/:id/lists`, () => HttpResponse.json({ success: true })),
  http.patch(`${API}/api/places/visits/:id`, () => HttpResponse.json(visit)),
  http.delete(`${API}/api/places/visits/:id`, () => HttpResponse.json({ success: true })),
  http.post(`${API}/api/lists/:id/invites`, () =>
    HttpResponse.json(pendingInvite, { status: 201 }),
  ),
  http.delete(`${API}/api/lists/:id/invites/:inviteId`, () => HttpResponse.json({ success: true })),
  http.delete(`${API}/api/lists/:id/collaborators/:userId`, () =>
    HttpResponse.json({ success: true }),
  ),
  http.post(`${API}/api/lists/invites/accept`, () => HttpResponse.json(pendingInvite)),
  http.post(`${API}/api/lists/invites/decline`, () => HttpResponse.json({ success: true })),
  http.patch(`${API}/api/lists/:id`, () => HttpResponse.json(ownList)),
  http.delete(`${API}/api/lists/:id`, () => HttpResponse.json({ success: true })),
  http.delete(`${API}/api/places/:id`, () => HttpResponse.json({ success: true })),
];
