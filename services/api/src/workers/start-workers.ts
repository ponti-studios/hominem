import { QUEUE_NAMES, chatGenerationEffectsQueue, messagingInboundQueue } from '@hominem/queues';
import { logger } from '@hominem/telemetry';

import { startHoldSweeper } from '../application/credit-settle.runtime';
import { startProactivityScheduler } from '../application/proactivity-schedule.runtime';
import { startAirportCatalogueSyncWorker } from './airport-catalogue-sync';
import { startChatFileCleanupWorker } from './chat-file-cleanup';
import { startChatGenerationEffectsWorker } from './chat-generation-effects';
import { startEmbeddingGenerationWorker } from './embedding-generation';
import { startFileProcessingWorker } from './file-processing';
import { startMessagingInboundWorker } from './messaging-inbound';
import { startProviderKeyCheck } from './provider-key-check';
import { startResumeAnalysisWorker } from './resume-analysis';
import { startSpeechUsageReconciliationWorker } from './speech-usage-reconciliation';
import { startStaleUploadCleanup } from './stale-upload-cleanup';

/**
 * Starts all BullMQ queue workers and periodic background sweepers, returning a
 * shutdown callback that stops them cleanly.
 */
export async function startWorkers(): Promise<() => Promise<void>> {
  const fileProcessingWorker = startFileProcessingWorker();
  const embeddingGenerationWorker = startEmbeddingGenerationWorker();
  const resumeAnalysisWorker = startResumeAnalysisWorker();
  const speechUsageReconciliationWorker = startSpeechUsageReconciliationWorker();
  // Started here (not elsewhere) so dev watchers actually reload the queue handlers.
  const chatFileCleanupWorker = startChatFileCleanupWorker();
  const [chatGenerationEffectsWorker, airportCatalogueSyncWorker] = await Promise.all([
    startChatGenerationEffectsWorker(),
    startAirportCatalogueSyncWorker(),
  ]);
  const messagingInboundWorker = startMessagingInboundWorker();
  const stopHoldSweeper = startHoldSweeper();
  const stopProviderKeyCheck = startProviderKeyCheck();
  const stopStaleUploadCleanup = startStaleUploadCleanup();
  const stopProactivityScheduler = startProactivityScheduler();

  logger.info('worker_started', { queue: 'file-processing' });
  logger.info('worker_started', { queue: 'embedding-generation' });
  logger.info('worker_started', { queue: QUEUE_NAMES.RESUME_ANALYSIS });
  logger.info('worker_started', { queue: QUEUE_NAMES.SPEECH_USAGE_RECONCILIATION });
  logger.info('worker_started', { queue: QUEUE_NAMES.CHAT_FILE_CLEANUP });
  logger.info('worker_started', { queue: QUEUE_NAMES.CHAT_GENERATION_EFFECTS });
  logger.info('worker_started', { queue: 'airport-catalogue-sync' });
  logger.info('worker_started', { queue: QUEUE_NAMES.MESSAGING_INBOUND });

  return async () => {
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
  };
}
