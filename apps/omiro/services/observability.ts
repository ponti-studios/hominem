import * as Application from 'expo-application';
import Constants from 'expo-constants';
import NewRelic from 'newrelic-react-native-agent';

import { APP_ENV } from '~/constants';

const rawNewRelicAppValue = Constants.expoConfig?.extra?.newRelicIosAppValue;
const newRelicIosAppValue = typeof rawNewRelicAppValue === 'string' ? rawNewRelicAppValue : '';

const isNewRelicEnabled = APP_ENV === 'production' && Boolean(newRelicIosAppValue);

if (isNewRelicEnabled) {
  NewRelic.startAgent(newRelicIosAppValue, {
    analyticsEventEnabled: true,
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

type EventAttributes = Record<string, string | number | boolean | null | undefined>;

// New Relic can't edit or delete what it has stored, so attributes never carry an email address,
// message text or anything else a person typed.
function present(attributes: EventAttributes): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(attributes).flatMap(([key, value]) => (value == null ? [] : [[key, value]])),
  );
}

export function trackEvent(name: string, attributes: EventAttributes = {}) {
  if (!isNewRelicEnabled) {
    return;
  }
  NewRelic.recordCustomEvent('OmiroEvent', name, new Map(Object.entries(present(attributes))));
}

/** Ties what follows to a user id, or to nobody once signed out. */
export function identifyUser(userId: string | null) {
  if (!isNewRelicEnabled) {
    return;
  }
  NewRelic.setUserId(userId ?? '');
}

/** Records where an error happened and what kind it was, without its message. */
export function recordSafeError(error: Error, attributes: EventAttributes = {}) {
  if (!isNewRelicEnabled) {
    return;
  }
  const safeError = new Error('Application error');
  safeError.name = 'ApplicationError';
  safeError.stack = error.stack?.split('\n').slice(1, 21).join('\n');
  NewRelic.recordError(safeError, false, present(attributes));
}
