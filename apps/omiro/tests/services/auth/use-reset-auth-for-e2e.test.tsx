// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const mockSignOut = vi.fn();
const mockClearPersistedQueryCache = vi.fn();
const mockClearAllData = vi.fn();
const { mockE2ETesting } = vi.hoisted(() => ({ mockE2ETesting: { value: false } }));

vi.mock('~/constants', () => ({
  get E2E_TESTING() {
    return mockE2ETesting.value;
  },
}));

vi.mock('~/services/auth/auth-client', () => ({
  authClient: { signOut: mockSignOut },
}));

vi.mock('~/services/query-persistence', () => ({
  clearPersistedQueryCache: mockClearPersistedQueryCache,
}));

vi.mock('~/services/finance/use-plan', () => ({ clearSavedPlans: vi.fn() }));
vi.mock('~/services/tasks/task-service-instance', () => ({ clearTaskData: vi.fn() }));
vi.mock('~/services/storage/local-store', () => ({
  LocalStore: { clearAllData: mockClearAllData },
}));

const { useResetAuthForE2E } = await import('~/services/auth/hooks/use-reset-auth-for-e2e');

describe('useResetAuthForE2E', () => {
  afterEach(() => {
    mockE2ETesting.value = false;
    vi.clearAllMocks();
  });

  it('is a no-op outside of e2e mode', async () => {
    mockE2ETesting.value = false;
    const { result } = renderHookWithQueryClient(() => useResetAuthForE2E());

    await act(async () => {
      await result.current();
    });

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockClearPersistedQueryCache).not.toHaveBeenCalled();
    expect(mockClearAllData).not.toHaveBeenCalled();
  });

  it('signs out, clears the query cache, and wipes local storage in e2e mode', async () => {
    mockE2ETesting.value = true;
    mockSignOut.mockResolvedValueOnce({ error: null });
    const { result, queryClient } = renderHookWithQueryClient(() => useResetAuthForE2E());
    queryClient.setQueryData(['some', 'key'], 'value');
    const clearSpy = vi.spyOn(queryClient, 'clear');

    await act(async () => {
      await result.current();
    });

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    expect(mockClearAllData).toHaveBeenCalledTimes(1);
  });

  it('still clears the query cache and local storage when the server sign-out call fails', async () => {
    mockE2ETesting.value = true;
    mockSignOut.mockRejectedValueOnce(new Error('network down'));
    const { result, queryClient } = renderHookWithQueryClient(() => useResetAuthForE2E());
    const clearSpy = vi.spyOn(queryClient, 'clear');

    await act(async () => {
      await result.current();
    });

    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    expect(mockClearAllData).toHaveBeenCalledTimes(1);
  });
});
