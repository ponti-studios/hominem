import { db } from '@hominem/db/core';
import { FileRepository } from '@hominem/db/files';
import { QUEUE_NAMES } from '@hominem/queues';
import { redis as cache } from '@hominem/queues/redis';
import { fileStorageService } from '@hominem/storage';
import { logger } from '@hominem/telemetry';
import { Worker } from 'bullmq';

import { FileProcessorService } from '../application/file-processing.service';
import { getWorkerConcurrency } from './concurrency';
import { describeImageForChat, summarizeDocumentForChat } from './file-analysis';

let worker: Worker | null = null;

interface FileProcessingJobData {
  jobId: string;
  userId: string;
  fileId: string;
  storageKey: string;
  url: string;
  originalName: string;
  mimetype: string;
  size: number;
}

async function processFileUploadJob(data: FileProcessingJobData) {
  const storedBuffer = await fileStorageService.getFileByPath(data.storageKey);
  if (!storedBuffer) {
    logger.error('file_storage_object_missing', {
      operation: 'file.processing',
      failureType: 'file.storage.object_missing',
      fileId: data.fileId,
    });
    return;
  }

  const arrayBuffer = Uint8Array.from(storedBuffer).buffer;

  const processed = await FileProcessorService.processFile(
    arrayBuffer,
    data.originalName,
    data.mimetype,
    data.fileId,
  );

  if (processed.type === 'image') {
    processed.textContent = await describeImageForChat(
      arrayBuffer,
      data.mimetype,
      data.fileId,
      data.userId,
    );
  } else if (processed.type === 'document' && processed.textContent) {
    const summary = await summarizeDocumentForChat(
      processed.textContent,
      data.fileId,
      data.mimetype,
      data.userId,
    );
    if (summary) {
      processed.content = summary;
      processed.metadata = { ...processed.metadata, summary };
    }
  }

  await FileRepository.saveProcessed(db, {
    id: data.fileId,
    userId: data.userId,
    ...(processed.content != null ? { content: processed.content } : {}),
    ...(processed.textContent != null ? { textContent: processed.textContent } : {}),
    ...(processed.metadata != null ? { metadata: processed.metadata } : {}),
  });
}

export function startFileProcessingWorker() {
  if (worker) {
    return worker;
  }

  worker = new Worker(QUEUE_NAMES.FILE_PROCESSING, async (job) => processFileUploadJob(job.data), {
    connection: cache,
    concurrency: getWorkerConcurrency(QUEUE_NAMES.FILE_PROCESSING),
  });

  worker.on('failed', (job, error) => {
    logger.error('file_processing_failed', {
      operation: 'file.processing',
      failureType: 'file.processing.failed',
      failureStage: 'processing',
      retryable: Boolean(job && job.attemptsMade < (job.opts.attempts ?? 1)),
      jobId: job?.id,
      error,
    });
  });

  return worker;
}
