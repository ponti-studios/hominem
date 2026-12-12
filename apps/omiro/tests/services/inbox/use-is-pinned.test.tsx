// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const sidebarGet = vi.fn();

vi.mock('@hominem/rpc/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/rpc/react')>()),
  useApiClient: () => ({ api: { inbox: { sidebar: { $get: sidebarGet } } } }),
}));

const { useIsPinned } = await import('~/services/inbox/use-sidebar');

function sidebar(pinned: { kind: 'chat' | 'note'; id: string }[]) {
  return { json: async () => ({ pinned, chats: [], notes: [] }) };
}

describe('useIsPinned', () => {
  it('reads the sidebar itself when the drawer never loaded it', async () => {
    sidebarGet.mockResolvedValue(sidebar([{ kind: 'note', id: 'n1' }]));
    const { result } = renderHookWithQueryClient(() => useIsPinned('note', 'n1'));

    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('is false for an item that is not pinned', async () => {
    sidebarGet.mockResolvedValue(sidebar([{ kind: 'note', id: 'other' }]));
    const { result } = renderHookWithQueryClient(() => useIsPinned('note', 'n1'));

    await waitFor(() => expect(sidebarGet).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });
});
