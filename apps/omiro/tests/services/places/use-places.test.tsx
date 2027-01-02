// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
  visits: vi.fn(),
}));

vi.mock('@hominem/rpc/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/rpc/react')>()),
  useApiClient: () => ({
    api: {
      places: {
        $get: mocks.list,
        ':id': { $delete: mocks.remove, $get: mocks.get, visits: { $get: mocks.visits } },
      },
    },
  }),
}));

const { useDeletePlace, usePlace, usePlaces, usePlaceVisits } =
  await import('~/services/places/use-places');

describe('places queries', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads the saved places', async () => {
    mocks.list.mockResolvedValueOnce({ json: async () => [{ id: 'place-1' }] });
    const { result } = renderHookWithQueryClient(() => usePlaces());
    await waitFor(() => expect(result.current.data).toEqual([{ id: 'place-1' }]));
  });

  it('loads one place and its visits by id', async () => {
    mocks.get.mockResolvedValueOnce({ json: async () => ({ id: 'place-1' }) });
    mocks.visits.mockResolvedValueOnce({ json: async () => [{ id: 'visit-1' }] });
    const place = renderHookWithQueryClient(() => usePlace('place-1'));
    const visits = renderHookWithQueryClient(() => usePlaceVisits('place-1'));
    await waitFor(() => expect(place.result.current.data).toEqual({ id: 'place-1' }));
    await waitFor(() => expect(visits.result.current.data).toEqual([{ id: 'visit-1' }]));
    expect(mocks.get).toHaveBeenCalledWith({ param: { id: 'place-1' } });
    expect(mocks.visits).toHaveBeenCalledWith({ param: { id: 'place-1' } });
  });

  it('stays idle without an id', () => {
    renderHookWithQueryClient(() => usePlace(undefined));
    renderHookWithQueryClient(() => usePlaceVisits(undefined));
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.visits).not.toHaveBeenCalled();
  });

  it('finishes a delete without waiting for the list, so the open card can close first', async () => {
    mocks.list.mockResolvedValueOnce({ json: async () => [{ id: 'place-1' }] });
    mocks.list.mockReturnValue(new Promise(() => {}));
    mocks.remove.mockResolvedValueOnce({ json: async () => ({ success: true }) });
    const { result } = renderHookWithQueryClient(() => ({
      list: usePlaces(),
      remove: useDeletePlace(),
    }));
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    const onSuccess = vi.fn();
    act(() => result.current.remove.mutate('place-1', { onSuccess }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });
});
