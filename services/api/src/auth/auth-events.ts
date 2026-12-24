import { logger } from '@hominem/telemetry';
import type { MiddlewareHandler } from 'hono';

/**
 * One log line, `auth_event`, for every authentication state, so New Relic can facet on
 * `operation` and `outcome`. Never add emails, user IDs, codes, tokens or full URLs here.
 */
export type AuthOperation =
  | 'login_page'
  | 'otp_send'
  | 'otp_verify'
  | 'consent_page'
  | 'consent_decision'
  | 'error_page'
  | 'logout'
  | 'account_page'
  | 'app_handoff'
  | 'auth_api'
  | 'session_check'
  | 'api_request'
  | 'mcp_request';

const SUCCESS_OUTCOMES = new Set([
  'ok',
  'shown',
  'shown_email',
  'shown_otp',
  'already_signed_in',
  'sent',
  'signed_in',
  'signed_out',
  'approved',
  'denied',
  'login_required',
]);

type AuthEventDetails = {
  path?: string;
  statusCode?: number;
  failureType?: string;
  /** Host of a rejected return address: the thing to add to the trusted origins. */
  returnHost?: string;
};

export function trackAuth(
  operation: AuthOperation,
  outcome: string,
  details: AuthEventDetails = {},
) {
  const level = SUCCESS_OUTCOMES.has(outcome) ? 'info' : 'warn';
  logger[level]('auth_event', { operation, outcome, ...details });
}

export function returnHostOf(resumeQuery: string): string | undefined {
  const params = new URLSearchParams(resumeQuery);
  const target = params.get('next') ?? params.get('redirect_uri');
  if (!target || !URL.canParse(target)) return undefined;
  return new URL(target).hostname.slice(0, 100) || undefined;
}

/** Keeps free text from a query string out of the logs: only short error codes get through. */
export function errorCodeOf(value: string | undefined): string {
  return value && /^[a-z_]{1,64}$/i.test(value) ? value : 'unknown';
}

export function hasSessionCookie(headers: Headers): boolean {
  return /better-auth\.session_token=/.test(headers.get('cookie') ?? '');
}

// Known Better Auth paths only, so a probe cannot invent new values.
const AUTH_API_PATHS = new Set([
  'get-session',
  'session',
  'logout',
  'sign-out',
  'sign-in/email-otp',
  'email-otp/send-verification-otp',
  'one-time-token/generate',
  'one-time-token/verify',
  'multi-session/list-device-sessions',
  'multi-session/set-active',
  'multi-session/revoke',
  'oauth2/authorize',
  'oauth2/consent',
  'oauth2/register',
  'oauth2/token',
  'oauth2/revoke',
]);

function outcomeFor(status: number) {
  if (status < 400) return 'ok';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate_limited';
  return status >= 500 ? 'error' : 'rejected';
}

/** Records what the native auth API, MCP and protected routes answered. */
export function authTracking(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    const { path } = c.req;
    const status = c.res.status;
    const details = { statusCode: status };

    if (path.startsWith('/api/auth/')) {
      const name = path.slice('/api/auth/'.length);
      const known = AUTH_API_PATHS.has(name) ? name : 'other';
      if (known === 'get-session' && status < 400) {
        // A signed-out answer is normal, unless the caller thought it had a session.
        if (hasSessionCookie(c.req.raw.headers) && (await c.res.clone().text()) === 'null') {
          trackAuth('session_check', 'invalid_session', details);
        }
        return;
      }
      trackAuth('auth_api', outcomeFor(status), { ...details, path: known });
    } else if (path.startsWith('/api/mcp')) {
      if ([401, 403, 429, 503].includes(status)) {
        trackAuth('mcp_request', outcomeFor(status), details);
      }
    } else if (status === 401 || status === 403) {
      trackAuth('api_request', outcomeFor(status), details);
    }
  };
}
