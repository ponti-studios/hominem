import { logger } from '@hominem/telemetry';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import NewRelic from 'newrelic-react-native-agent';
import { AppState, type AppStateStatus } from 'react-native';

import { APP_ENV } from '~/constants';

import { posthog } from './posthog';

const rawNewRelicAppValue = Constants.expoConfig?.extra?.newRelicIosAppValue;
const newRelicIosAppValue = typeof rawNewRelicAppValue === 'string' ? rawNewRelicAppValue : '';

export const isNewRelicEnabled = APP_ENV === 'production' && Boolean(newRelicIosAppValue);

if (isNewRelicEnabled) {
  NewRelic.startAgent(newRelicIosAppValue, {
    analyticsEventEnabled: false,
    nativeCrashReportingEnabled: true,
    crashReportingEnabled: true,
    interactionTracingEnabled: true,
    networkRequestEnabled: true,
    networkErrorRequestEnabled: true,
    httpResponseBodyCaptureEnabled: false,
    loggingEnabled: false,
    collectorAddress: 'mobile-collector.eu01.nr-data.net',
    crashCollectorAddress: 'mobile-crash.eu01.nr-data.net',
    jsErrorReportingEnabled: true,
  });
  NewRelic.setJSAppVersion(Application.nativeApplicationVersion ?? '1.0.0');
  NewRelic.setAttribute('environment', APP_ENV);
}

function flushPostHog() {
  posthog.flush().catch((error) => {
    logger.error('[PostHog] Flush failed:', error);
  });
}

export const initObservability = () => {
  const handleAppStateChange = (state: AppStateStatus) => {
    if (state === 'background') {
      flushPostHog();
    }
  };

  const subscription = AppState.addEventListener('change', handleAppStateChange);

  return () => {
    subscription.remove();
    flushPostHog();
  };
};
