import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { captureAuthAnalyticsEvent, captureAuthAnalyticsFailure } from '~/services/auth/analytics';
import { authClient } from '~/services/auth/auth-client';
import { clearLocalSessionState } from '~/services/auth/clear-local-session-state';

export function useSignOut(currentEmail: string | null | undefined, accountId?: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const startedAt = Date.now();
    let statusCode: number | undefined;

    captureAuthAnalyticsEvent('auth_sign_out_started', {
      phase: 'sign_out',
      email: currentEmail ?? undefined,
    });

    let signOutError: Error | null = null;
    try {
      await authClient.signOut();
      statusCode = 200;
    } catch (error) {
      signOutError =
        error instanceof Error ? error : new Error('Failed to sign out. Please try again.');
    }

    await clearLocalSessionState(queryClient, accountId);

    if (signOutError) {
      captureAuthAnalyticsFailure('auth_sign_out_failed', {
        phase: 'sign_out',
        durationMs: Date.now() - startedAt,
        email: currentEmail ?? undefined,
        error: signOutError,
        statusCode,
      });
      throw signOutError;
    }

    captureAuthAnalyticsEvent('auth_sign_out_succeeded', {
      phase: 'sign_out',
      durationMs: Date.now() - startedAt,
      email: currentEmail ?? undefined,
      statusCode,
    });
  }, [accountId, currentEmail, queryClient]);
}
