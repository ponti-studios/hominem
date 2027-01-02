import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';

import { boroughMarket, ownList, pendingInvite, sharedList, visit } from '../fixtures/places';

export const API = 'http://api.test';

/** Every request the client made, as `METHOD /path`, with its body when it sent one. */
export const requests: { body: unknown; call: string }[] = [];

export const server = setupServer();

server.events.on('request:start', ({ request }) => {
  const call = `${request.method} ${new URL(request.url).pathname}`;
  if (request.method === 'GET') {
    requests.push({ body: null, call });
    return;
  }
  void request
    .clone()
    .json()
    .catch(() => null)
    .then((body) => requests.push({ body, call }));
});

export const get = (path: string, body: JsonBodyType, status = 200) =>
  http.get(`${API}${path}`, () => HttpResponse.json(body, { status }));

export const placesHandlers = [
  get('/api/places', [boroughMarket]),
  get('/api/lists', [sharedList, ownList]),
  get('/api/lists/invites/received', []),
  get('/api/lists/:id/invites', [pendingInvite]),
  get(`/api/places/${boroughMarket.id}`, boroughMarket),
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
