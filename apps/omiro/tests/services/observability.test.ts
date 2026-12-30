import { beforeEach, describe, expect, it, vi } from 'vitest';

import { captureAuthAnalyticsFailure } from '~/services/auth/analytics';

const newRelic = vi.hoisted(() => ({
  startAgent: vi.fn(),
  setJSAppVersion: vi.fn(),
  setAttribute: vi.fn(),
  setUserId: vi.fn(),
  recordCustomEvent: vi.fn(),
  recordError: vi.fn(),
}));

vi.mock('newrelic-react-native-agent', () => ({ default: newRelic }));
vi.mock('expo-application', () => ({ nativeApplicationVersion: '2.0.0' }));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: { newRelicIosAppValue: 'app-token' } } },
}));
vi.mock('~/constants', () => ({ APP_ENV: 'production', RELEASE_CHANNEL: 'production' }));
vi.mock('~/services/auth/api-origin', () => ({ getApiBaseOrigin: () => 'https://api.example' }));

describe('what Omiro sends to New Relic', () => {
  beforeEach(() => {
    newRelic.recordCustomEvent.mockClear();
    newRelic.recordError.mockClear();
  });

  it('keeps the email address and the error message out, because neither can be deleted', () => {
    captureAuthAnalyticsFailure('auth_verify_failed', {
      phase: 'email_otp_verify',
      email: 'someone@work.example',
      error: new Error('no account for someone@work.example'),
    });

    expect(newRelic.recordCustomEvent).toHaveBeenCalledWith(
      'OmiroEvent',
      'auth_verify_failed',
      expect.any(Map),
    );
    const sent = JSON.stringify([
      [...newRelic.recordCustomEvent.mock.calls[0]![2]],
      newRelic.recordError.mock.calls[0]![0].message,
      newRelic.recordError.mock.calls[0]![0].stack,
      newRelic.recordError.mock.calls[0]![2],
    ]);
    expect(sent).toContain('work.example');
    expect(sent).not.toContain('someone@');
    expect(sent).not.toContain('no account');
  });
});
