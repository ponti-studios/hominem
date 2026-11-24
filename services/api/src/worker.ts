// Needs to load before anything that reads process.env at import time (e.g.
// @hominem/queues' Redis client) - keep this import first, don't let auto-sort move it.
import 'dotenv/config';
import { createServer } from 'node:http';

import { QUEUE_NAMES, chatGenerationEffectsQueue, messagingInboundQueue } from '@hominem/queues';
import { logger } from '@hominem/telemetry';

import { startHoldSweeper } from './application/credit-settle.runtime';
import { startProactivityScheduler } from './application/proactivity-schedule.runtime';
import { env } from './env';
import { initRuntime } from './runtime';
import { startAirportCatalogueSyncWorker } from './workers/airport-catalogue-sync';
import { startChatFileCleanupWorker } from './workers/chat-file-cleanup';
import { startChatGenerationEffectsWorker } from './workers/chat-generation-effects';
import { startEmbeddingGenerationWorker } from './workers/embedding-generation';
import { startFileProcessingWorker } from './workers/file-processing';
import { startMessagingInboundWorker } from './workers/messaging-inbound';
import { startProviderKeyCheck } from './workers/provider-key-check';
import { startResumeAnalysisWorker } from './workers/resume-analysis';
import { startSpeechUsageReconciliationWorker } from './workers/speech-usage-reconciliation';
import { startStaleUploadCleanup } from './workers/stale-upload-cleanup';

const runtime = initRuntime('worker');

const fileProcessingWorker = startFileProcessingWorker();
const embeddingGenerationWorker = startEmbeddingGenerationWorker();
const resumeAnalysisWorker = startResumeAnalysisWorker();
const speechUsageReconciliationWorker = startSpeechUsageReconciliationWorker();
// Started here (not elsewhere) so dev watchers actually reload the queue handlers.
const chatFileCleanupWorker = startChatFileCleanupWorker();
const chatGenerationEffectsWorker = await startChatGenerationEffectsWorker();
const airportCatalogueSyncWorker = await startAirportCatalogueSyncWorker();
const messagingInboundWorker = startMessagingInboundWorker();
const stopHoldSweeper = startHoldSweeper();
const stopProviderKeyCheck = startProviderKeyCheck();
const stopStaleUploadCleanup = startStaleUploadCleanup();
const stopProactivityScheduler = startProactivityScheduler();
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
  async () => {
    stopHoldSweeper();
    stopProviderKeyCheck();
    stopStaleUploadCleanup();
    stopProactivityScheduler();
    await Promise.all([
      fileProcessingWorker.close(),
      embeddingGenerationWorker.close(),
      resumeAnalysisWorker.close(),
      speechUsageReconciliationWorker.close(),
      chatFileCleanupWorker.close(),
      chatGenerationEffectsWorker.close(),
      chatGenerationEffectsQueue.close(),
      airportCatalogueSyncWorker.close(),
      messagingInboundWorker.close(),
      messagingInboundQueue.close(),
    ]);
  },
  () => new Promise<void>((resolve) => healthServer.close(() => resolve())),
);

logger.info('worker_started', { queue: 'file-processing' });
logger.info('worker_started', { queue: 'embedding-generation' });
logger.info('worker_started', { queue: QUEUE_NAMES.RESUME_ANALYSIS });
logger.info('worker_started', { queue: QUEUE_NAMES.SPEECH_USAGE_RECONCILIATION });
logger.info('worker_started', { queue: QUEUE_NAMES.CHAT_FILE_CLEANUP });
logger.info('worker_started', { queue: QUEUE_NAMES.CHAT_GENERATION_EFFECTS });
logger.info('worker_started', { queue: 'airport-catalogue-sync' });
logger.info('worker_started', { queue: QUEUE_NAMES.MESSAGING_INBOUND });
