import { logger } from '@hominem/telemetry';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { E2E_TESTING } from '~/constants';
import { authClient } from '~/services/auth/auth-client';
import { clearLocalSessionState } from '~/services/auth/clear-local-session-state';

export function useResetAuthForE2E(accountId?: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    if (!E2E_TESTING) {
      return;
    }
    await authClient
      .signOut()
      .catch((error) => logger.warn('[useResetAuthForE2E] Best-effort sign-out failed', { error }));
    await clearLocalSessionState(queryClient, accountId);
  }, [accountId, queryClient]);
}
