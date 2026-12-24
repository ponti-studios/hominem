import { logger } from '@hominem/telemetry';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authTracking, errorCodeOf, returnHostOf, trackAuth } from './auth-events';

const app = new Hono()
  .use('*', authTracking())
  .get('/api/auth/get-session', (c) => c.body('null'))
  .post('/api/auth/sign-in/email-otp', (c) => c.body(null, 400))
  .get('/api/private', (c) => c.body(null, 401))
  .get('/api/mcp', (c) => c.body(null, 200));

describe('auth events', () => {
  let info: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    info = vi.spyOn(logger, 'info').mockImplementation(() => {});
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('logs successes as info and failures as warnings', () => {
    trackAuth('otp_verify', 'signed_in');
    trackAuth('otp_verify', 'failed', { statusCode: 400 });

    expect(info).toHaveBeenCalledWith('auth_event', {
      operation: 'otp_verify',
      outcome: 'signed_in',
    });
    expect(warn).toHaveBeenCalledWith('auth_event', {
      operation: 'otp_verify',
      outcome: 'failed',
      statusCode: 400,
    });
  });

  it('keeps only the host of a return address and only short error codes', () => {
    expect(returnHostOf('next=https%3A%2F%2Fnewsboy.ponti.io%2Fx%3Fa%3D1')).toBe(
      'newsboy.ponti.io',
    );
    expect(returnHostOf('next=nonsense')).toBeUndefined();
    expect(errorCodeOf('access_denied')).toBe('access_denied');
    expect(errorCodeOf('someone@example.com')).toBe('unknown');
  });

  it('records a session cookie that no longer works', async () => {
    await app.request('/api/auth/get-session');
    expect(warn).not.toHaveBeenCalled();

    await app.request('/api/auth/get-session', {
      headers: { cookie: '__Secure-better-auth.session_token=stale' },
    });
    expect(warn).toHaveBeenCalledWith('auth_event', {
      operation: 'session_check',
      outcome: 'invalid_session',
      statusCode: 200,
    });
  });

  it('records rejections and stays quiet on healthy MCP calls', async () => {
    await app.request('/api/auth/sign-in/email-otp', { method: 'POST' });
    await app.request('/api/private');
    await app.request('/api/mcp');

    expect(warn.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      { operation: 'auth_api', outcome: 'rejected', statusCode: 400, path: 'sign-in/email-otp' },
      { operation: 'api_request', outcome: 'unauthorized', statusCode: 401 },
    ]);
  });
});
