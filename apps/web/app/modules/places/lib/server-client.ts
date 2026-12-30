import { createApiClient } from '@hominem/rpc';

import { serverEnv } from '~/lib/env.server';

// Server-side client for the anonymous share pages. The public API routes
// don't read a session, so no cookie forwarding is needed.
export function createPlacesPublicServerClient() {
  return createApiClient({
    baseUrl: serverEnv.HOMINEM_INTERNAL_API_URL,
    throwOnError: false,
    getHeaders: () => ({ Origin: serverEnv.PUBLIC_APP_URL }),
  }).api;
}
