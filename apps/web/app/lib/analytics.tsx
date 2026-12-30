import { useEffect, type ReactNode } from 'react';

const accountID: string | undefined = import.meta.env.VITE_NEWRELIC_BROWSER_ACCOUNT_ID;
const applicationID: string | undefined = import.meta.env.VITE_NEWRELIC_BROWSER_APP_ID;
const licenseKey: string | undefined = import.meta.env.VITE_NEWRELIC_BROWSER_KEY;
// The account is in New Relic's EU region.
const beacon = 'bam.eu01.nr-data.net';

/**
 * Page views, route changes and browser errors, sent to New Relic. Off unless all three values are
 * set. The agent is large, so it loads on an idle callback after first paint. Session replay and
 * traces stay off, and so does distributed tracing, which would add headers to API calls.
 */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (!accountID || !applicationID || !licenseKey) return;
    let cancelled = false;
    const idle =
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback
        : (callback: () => void) => window.setTimeout(callback, 200);
    idle(() => {
      if (cancelled) return;
      void import('@newrelic/browser-agent/loaders/browser-agent').then(({ BrowserAgent }) => {
        if (cancelled) return;
        new BrowserAgent({
          info: { beacon, errorBeacon: beacon, licenseKey, applicationID, sa: 1 },
          loader_config: {
            accountID,
            trustKey: accountID,
            agentID: applicationID,
            licenseKey,
            applicationID,
          },
          init: {
            distributed_tracing: { enabled: false },
            session_replay: { enabled: false },
            session_trace: { enabled: false },
          },
        });
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <>{children}</>;
}
