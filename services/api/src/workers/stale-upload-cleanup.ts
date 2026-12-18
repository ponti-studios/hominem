import { db } from '@hominem/db/core';
import { FileRepository } from '@hominem/db/files';
import { fileStorageService } from '@hominem/storage';
import { logger } from '@hominem/telemetry';

// A presigned PUT lives for minutes, so a row still pending after a day is never getting finished.
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;

export async function clearStaleUploads(now = new Date()): Promise<number> {
  const keys = await FileRepository.deleteStalePending(
    db,
    new Date(now.getTime() - STALE_AFTER_MS),
  );
  // Best effort, and usually a no-op: most abandoned uploads never sent any bytes.
  await Promise.all(keys.map((key) => fileStorageService.deleteByKey(key)));
  return keys.length;
}

/** Sweeps on boot and then hourly. Returns a function that stops it. */
export function startStaleUploadCleanup(): () => void {
  const run = async () => {
    try {
      const cleared = await clearStaleUploads();
      if (cleared > 0) logger.info('stale_uploads_cleared', { cleared });
    } catch (error) {
      logger.error('stale_upload_cleanup_error', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
  void run();
  const timer = setInterval(run, SWEEP_EVERY_MS);
  return () => clearInterval(timer);
}
