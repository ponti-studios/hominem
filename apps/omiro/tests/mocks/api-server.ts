import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';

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
