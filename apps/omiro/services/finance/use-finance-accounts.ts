import type { AccountGetOutput, AccountWithTransactions } from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useQuery } from '@tanstack/react-query';

export function useFinanceAccounts() {
  const client = useApiClient();
  return useQuery<AccountWithTransactions[]>({
    queryKey: queryKeys.finance.accounts.full,
    queryFn: async () => {
      const response = await client.api.finance.accounts.all.$get({ query: {} });
      const body = await response.json();
      return body.accounts;
    },
  });
}

export function useFinanceAccount(id: string | undefined) {
  const client = useApiClient();
  return useQuery<AccountGetOutput>({
    queryKey: queryKeys.finance.accounts.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) {
        throw new Error('Account id is required');
      }
      const response = await client.api.finance.accounts.get.$get({ query: { id } });
      return response.json();
    },
  });
}
