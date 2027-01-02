import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

import { ledgerHandlers as financeHandlers, listQueries } from '../mocks/finance-ledger-api';
import { route } from '../mocks/native-app-setup';
import { API, requests, server } from '../mocks/places-api';

/** Runs the real RPC client and hooks against the finance handlers. */
export function setUpFinanceApi() {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  beforeEach(() => {
    requests.length = 0;
    listQueries.length = 0;
    route.params = {};
    server.use(...financeHandlers);
  });
  afterEach(() => {
    cleanup();
    server.resetHandlers();
    vi.clearAllMocks();
  });
  afterAll(() => server.close());
}

export function renderScreen(screen: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        {screen}
      </HonoProvider>
    </QueryClientProvider>,
  );
}

/** The body of the last request to a finance path, once it has been sent. */
export const sent = (path: string) =>
  waitFor(() => {
    const request = requests.findLast(({ call }) => call === `POST /api/finance${path}`);
    expect(request).toBeDefined();
    return request?.body;
  });

export const wasSent = (path: string) =>
  requests.some(({ call }) => call === `POST /api/finance${path}`);
