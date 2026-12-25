import { createServer } from 'node:http';

import { initTelemetry } from '@hominem/telemetry/node';
import { describe, expect, it } from 'vitest';

describe('process memory telemetry', () => {
  it('exports process memory gauges over OTLP', async () => {
    const bodies: string[] = [];
    const collector = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        if (request.url === '/v1/metrics') bodies.push(body);
        response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
      });
    });
    await new Promise<void>((resolve) => collector.listen(0, '127.0.0.1', resolve));
    const address = collector.address();
    if (!address || typeof address === 'string') throw new Error('expected a TCP address');

    const telemetry = initTelemetry({
      serviceName: 'api',
      serviceVersion: '0.0.0',
      environment: 'test',
      otlpEndpoint: `http://127.0.0.1:${address.port}`,
    });
    // Shutting down flushes the metric reader, so there is no export interval to wait out.
    await telemetry.shutdown();
    collector.close();

    const exported = bodies.join('');
    for (const name of [
      'process.memory.usage',
      'nodejs.memory.heap_used',
      'nodejs.memory.heap_total',
      'nodejs.memory.external',
    ]) {
      expect(exported).toContain(`"${name}"`);
    }
  });
});
