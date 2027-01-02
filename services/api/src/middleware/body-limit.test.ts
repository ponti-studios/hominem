import { request } from 'node:http';

import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { requestBodyLimit } from './body-limit';

const app = new Hono()
  .use('*', requestBodyLimit())
  .post('/anything', async (c) => c.text(String((await c.req.text()).length)))
  .post('/api/files', async (c) => c.text(String((await c.req.text()).length)))
  .post('/api/career/*', async (c) => c.text(String((await c.req.text()).length)))
  .post('/api/voice/transcribe', async (c) => c.text(String((await c.req.text()).length)));

const post = (path: string, size: number) =>
  app.request(path, { method: 'POST', body: 'x'.repeat(size) });

describe('request body limit', () => {
  it('lets small bodies through', async () => {
    expect((await post('/anything', 1000)).status).toBe(200);
  });

  it('rejects bodies over 1 MB with 413', async () => {
    expect((await post('/anything', 1024 * 1024 + 1)).status).toBe(413);
  });

  it('allows bigger bodies on the file upload route', async () => {
    expect((await post('/api/files', 2 * 1024 * 1024)).status).toBe(200);
  });

  it.each(['documents', 'profile/image', 'resume/analyze', 'resume/convert'])(
    'allows bigger bodies on career/%s and nowhere else in career',
    async (route) => {
      expect((await post(`/api/career/${route}`, 2 * 1024 * 1024)).status).toBe(200);
      expect((await post('/api/career/applications/create', 2 * 1024 * 1024)).status).toBe(413);
    },
  );

  it('allows voice clips over 1 MB on the transcription route', async () => {
    expect((await post('/api/voice/transcribe', 2 * 1024 * 1024)).status).toBe(200);
  });

  it('skips the limiter for bodyless methods so preflights reach CORS', async () => {
    const guarded = new Hono().use('*', requestBodyLimit()).options('/x', (c) => c.body(null, 204));
    expect((await guarded.request('/x', { method: 'OPTIONS' })).status).toBe(204);
  });

  it('skips the limiter for DELETE so deletes reach their route', async () => {
    const guarded = new Hono()
      .use('*', requestBodyLimit())
      .delete('/x', (c) => c.json({ deleted: true }));
    const response = await guarded.request('/x', { method: 'DELETE' });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ deleted: true });
  });
});

// `app.request` builds standard Requests, so only a real server shows how uploads arrive.
describe('request body limit behind the Node server', () => {
  async function send(headers: Record<string, string>, body?: string) {
    let server: ReturnType<typeof serve> | undefined;
    const port = await new Promise<number>((resolve) => {
      server = serve({ fetch: app.fetch, port: 0, overrideGlobalObjects: false }, (info) =>
        resolve(info.port),
      );
    });
    try {
      return await new Promise<{ status: number; text: string }>((resolve, reject) => {
        const outgoing = request({ port, method: 'POST', path: '/anything', headers }, (res) => {
          let text = '';
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
        });
        outgoing.on('error', reject);
        outgoing.useChunkedEncodingByDefault = false;
        outgoing.end(body);
      });
    } finally {
      server?.close();
    }
  }
  const chunked = { 'transfer-encoding': 'chunked' };

  it('accepts a POST with no Content-Length', async () => {
    expect(await send({})).toEqual({ status: 200, text: '0' });
  });

  it('passes a chunked body on to the handler', async () => {
    expect(await send(chunked, 'hello')).toEqual({ status: 200, text: '5' });
  });

  it('rejects an oversized chunked body with 413', async () => {
    expect((await send(chunked, 'x'.repeat(1024 * 1024 + 1))).status).toBe(413);
  });
});
