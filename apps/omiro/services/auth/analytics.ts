import { APP_ENV, RELEASE_CHANNEL } from '~/constants';
import { recordSafeError, trackEvent } from '~/services/observability';

import { getApiBaseOrigin } from './api-origin';
import { normalizeEmail } from './validation';

type AuthAnalyticsPhase =
  | 'boot'
  | 'email_otp_request'
  | 'email_otp_verify'
  | 'sign_out'
  | 'session_recovery';

interface AuthAnalyticsContext {
  phase: AuthAnalyticsPhase;
  durationMs?: number;
  email?: string | null;
  error?: Error;
  source?: 'auth_provider';
  statusCode?: number;
}

function getEmailDomain(email?: string | null) {
  if (!email) {
    return null;
  }

  const normalizedEmail = normalizeEmail(email);
  const atIndex = normalizedEmail.lastIndexOf('@');
  if (atIndex === -1 || atIndex === normalizedEmail.length - 1) {
    return null;
  }

  return normalizedEmail.slice(atIndex + 1);
}

function buildAuthAnalyticsProperties(context: AuthAnalyticsContext) {
  return {
    apiBaseOrigin: getApiBaseOrigin(),
    appEnvironment: APP_ENV,
    durationMs: context.durationMs ?? null,
    emailDomain: getEmailDomain(context.email),
    errorName: context.error?.name ?? null,
    isTimeout: Boolean(
      context.error?.name === 'AbortError' || context.error?.message.includes('timed out'),
    ),
    phase: context.phase,
    releaseChannel: RELEASE_CHANNEL,
    source: context.source ?? 'auth_provider',
    statusCode: context.statusCode ?? null,
  };
}

export function captureAuthAnalyticsEvent(event: string, context: AuthAnalyticsContext) {
  trackEvent(event, buildAuthAnalyticsProperties(context));
}

export function captureAuthAnalyticsFailure(event: string, context: AuthAnalyticsContext) {
  const properties = buildAuthAnalyticsProperties(context);
  trackEvent(event, properties);

  if (context.error) {
    recordSafeError(context.error, properties);
  }
}
