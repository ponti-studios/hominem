import { trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { Hono } from 'hono';
import { afterAll, describe, expect, it } from 'vitest';

import { httpInstrumentation } from './http-instrumentation';

const exporter = new InMemorySpanExporter();
trace.setGlobalTracerProvider(
  new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }),
);

afterAll(() => {
  trace.disable();
});

describe('httpInstrumentation', () => {
  it('records the route template without ids, query strings or error messages', async () => {
    const app = new Hono();
    app.onError((_error, c) => c.text('failed', 500));
    app.use('*', httpInstrumentation());
    app.get('/api/chats/:id', () => {
      throw new Error('private message content');
    });

    const response = await app.request('/api/chats/abc-123?token=secret');

    expect(response.status).toBe(500);
    const [span] = exporter.getFinishedSpans();
    expect(span?.attributes).toMatchObject({
      'http.route': '/api/chats/:id',
      'http.response.status_code': 500,
    });
    const exported = JSON.stringify([span?.name, span?.attributes, span?.events, span?.status]);
    expect(exported).not.toMatch(/abc-123|secret|private message/);
  });
});
