// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

const mocks = vi.hoisted(() => ({
  all: vi.fn(),
  get: vi.fn(),
}));

vi.mock('@hominem/rpc/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/rpc/react')>()),
  useApiClient: () => ({
    api: {
      finance: {
        accounts: {
          all: { $get: mocks.all },
          get: { $get: mocks.get },
        },
      },
    },
  }),
}));

const { useFinanceAccount, useFinanceAccounts } =
  await import('~/services/finance/use-finance-accounts');

const account = {
  accountType: 'checking',
  archived: false,
  currencyCode: 'USD',
  currentBalance: 1234.56,
  id: 'acct-1',
  name: 'Checking',
  transactions: [],
  userId: 'user-1',
};

describe('finance account queries', () => {
  beforeEach(() => {
    mocks.all.mockReset();
    mocks.get.mockReset();
  });

  it('loads every account through the all endpoint', async () => {
    mocks.all.mockResolvedValueOnce({ json: async () => ({ accounts: [account] }) });

    const { result } = renderHookWithQueryClient(() => useFinanceAccounts());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.all).toHaveBeenCalledWith({ query: {} });
    expect(result.current.data).toEqual([account]);
  });

  it('loads one account and stays idle without an id', async () => {
    mocks.get.mockResolvedValueOnce({ json: async () => account });

    const { result } = renderHookWithQueryClient(() => useFinanceAccount('acct-1'));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.get).toHaveBeenCalledWith({ query: { id: 'acct-1' } });
    expect(result.current.data).toEqual(account);
  });

  it('does not request a missing account id', () => {
    const { result } = renderHookWithQueryClient(() => useFinanceAccount(undefined));

    expect(result.current.fetchStatus).toBe('idle');
    expect(mocks.get).not.toHaveBeenCalled();
  });
});
