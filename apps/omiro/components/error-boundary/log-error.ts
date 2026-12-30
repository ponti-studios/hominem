import { logger } from '@hominem/telemetry';
import type { ErrorInfo } from 'react';

import { recordSafeError } from '~/services/observability';

export function logError(
  error: Error,
  errorInfo?: ErrorInfo,
  context?: {
    feature?: string;
    route?: string;
  },
) {
  logger.error('[ErrorBoundary]', error);
  recordSafeError(error, {
    feature: context?.feature ?? 'unknown',
    routeAvailable: Boolean(context?.route),
    componentStackAvailable: Boolean(errorInfo?.componentStack),
  });
}
