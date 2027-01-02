// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, waitFor } from '@testing-library/react';
import { http } from 'msw';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDeletePlace, usePlace, usePlaces, usePlaceVisits } from '~/services/places/use-places';

import { boroughMarket } from '../../fixtures/places';
import { API, get, placesHandlers, requests, server } from '../../mocks/places-api';
import { renderHookWithQueryClient } from '../../utils/render-hook';

// The provider brings its own query client, so it is given one that does not retry.
function render<T>(hook: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
      {children}
    </HonoProvider>
  );
  return renderHookWithQueryClient(hook, { queryClient, wrapper });
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  server.use(...placesHandlers);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

describe('places queries', () => {
  it('loads the saved places, one place and its visits', async () => {
    const list = render(() => usePlaces());
    const place = render(() => usePlace(boroughMarket.id));
    const visits = render(() => usePlaceVisits(boroughMarket.id));
    await waitFor(() => expect(list.result.current.data).toEqual([boroughMarket]));
    await waitFor(() => expect(place.result.current.data).toEqual(boroughMarket));
    await waitFor(() => expect(visits.result.current.data).toEqual([]));
  });

  it('turns a malformed or failed response into an error', async () => {
    server.use(get('/api/places', { places: [] }), get('/api/places/missing', {}, 404));
    const list = render(() => usePlaces());
    const place = render(() => usePlace('missing'));
    await waitFor(() => expect(list.result.current.isError).toBe(true));
    await waitFor(() => expect(place.result.current.isError).toBe(true));
    expect(list.result.current.data).toBeUndefined();
  });

  it('stays idle without an id', () => {
    render(() => usePlace(undefined));
    render(() => usePlaceVisits(undefined));
    expect(requests).toEqual([]);
  });

  it('finishes a delete without waiting for the list, so the open card can close first', async () => {
    const { result } = render(() => ({ list: usePlaces(), remove: useDeletePlace() }));
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    // The refetch never answers.
    server.use(http.get(`${API}/api/places`, () => new Promise<never>(() => {})));
    const onSuccess = vi.fn();
    act(() => result.current.remove.mutate(boroughMarket.id, { onSuccess }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  });
});
