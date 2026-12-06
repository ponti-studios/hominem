// Needs to load before anything that reads process.env at import time (e.g.
// @hominem/queues' Redis client) - keep this import first, don't let auto-sort move it.
import 'dotenv/config';
import { createServer } from 'node:http';

import { env } from './env';
import { initRuntime } from './runtime';
import { startWorkers } from './workers/start-workers';

const runtime = initRuntime('worker');
const stopWorkers = await startWorkers();
const workerVersion = 'worker-v3';

const healthServer = createServer((req, res) => {
  if (req.url === '/health' && req.method === 'GET') {
    res.setHeader('x-worker-version', workerVersion);
    res.writeHead(200);
    res.end('ok');
  } else {
    res.writeHead(404);
    res.end();
  }
});
healthServer.listen(env.PORT ?? env.WORKER_PORT ?? 4041);

runtime.installSignalHandlers(
  stopWorkers,
  () => new Promise<void>((resolve) => healthServer.close(() => resolve())),
);
