import { logger } from '@hominem/telemetry';

import { env } from '../env';

const CHECK_EVERY_MS = 5 * 60 * 1000;
const KEY_INFO_URL = 'https://openrouter.ai/api/v1/key';
const CREDITS_URL = 'https://openrouter.ai/api/v1/credits';

type Log = Pick<typeof logger, 'error' | 'warn'>;

/**
 * Asks OpenRouter about the key prod actually uses, so an expired or empty key shows up as an
 * alert within minutes instead of as failed requests. Free: it doesn't run a model.
 *
 * `limit_remaining` is only the key's own spending cap. The account balance is a separate
 * endpoint that needs a management key, so that check runs only when one is configured.
 */
export async function checkProviderKey(
  key: string,
  log: Log = logger,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = fetch,
  managementKey?: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetchImpl(KEY_INFO_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Our network or theirs blipping isn't a key problem, so don't page for it.
    log.warn('provider_key_check_unreachable', { operation: 'provider.key_check' });
    return;
  }

  if (!response.ok) {
    log.error('provider_key_check_failed', {
      operation: 'provider.key_check',
      failureType: 'provider.key_check.rejected',
      statusCode: response.status,
      retryable: response.status >= 500,
    });
    return;
  }

  const body: { data?: { limit_remaining?: number | null } } = await response
    .json()
    .catch(() => ({}));
  const remaining = body.data?.limit_remaining;
  if (typeof remaining === 'number' && remaining <= 0) {
    log.error('provider_key_check_failed', {
      operation: 'provider.key_check',
      failureType: 'provider.key_check.key_limit_reached',
      statusCode: response.status,
      retryable: false,
    });
  }

  if (managementKey) await checkAccountBalance(managementKey, log, fetchImpl);
}

async function checkAccountBalance(
  managementKey: string,
  log: Log,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response>,
): Promise<void> {
  try {
    const response = await fetchImpl(CREDITS_URL, {
      headers: { Authorization: `Bearer ${managementKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      log.error('provider_key_check_failed', {
        operation: 'provider.credit_check',
        failureType: 'provider.credit_check.rejected',
        statusCode: response.status,
        retryable: response.status >= 500,
      });
      return;
    }
    const body: { data?: { total_credits?: number; total_usage?: number } } = await response
      .json()
      .catch(() => ({}));
    const { total_credits: credits, total_usage: usage } = body.data ?? {};
    if (typeof credits === 'number' && typeof usage === 'number' && credits - usage <= 0) {
      log.error('provider_key_check_failed', {
        operation: 'provider.credit_check',
        failureType: 'provider.credit_check.out_of_credit',
        statusCode: response.status,
        retryable: false,
      });
    }
  } catch {
    log.warn('provider_key_check_unreachable', { operation: 'provider.credit_check' });
  }
}

/** Checks the key every few minutes. Returns a function that stops it. */
export function startProviderKeyCheck(): () => void {
  // Scripted and local runs use a fake key, so there is nothing to check.
  if (process.env.NODE_ENV !== 'production') return () => undefined;
  const run = () =>
    checkProviderKey(env.OPENROUTER_API_KEY, logger, fetch, env.OPENROUTER_MANAGEMENT_KEY).catch(
      () => undefined,
    );
  run();
  const timer = setInterval(run, CHECK_EVERY_MS);
  return () => clearInterval(timer);
}
