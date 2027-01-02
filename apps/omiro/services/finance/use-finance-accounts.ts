import type { AccountCreateInput, AccountWithTransactions } from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { accountLedgerSchema, financeAccountSchema, financeAccountsSchema } from './finance-schema';

export function useFinanceAccounts() {
  const client = useApiClient();
  return useQuery<AccountWithTransactions[]>({
    queryKey: queryKeys.finance.accounts.full,
    queryFn: async () => {
      const response = await client.api.finance.accounts.all.$get({ query: {} });
      return financeAccountsSchema.parse(await response.json()).accounts;
    },
  });
}

export function useFinanceAccount(id: string | undefined) {
  const client = useApiClient();
  return useQuery<AccountWithTransactions>({
    queryKey: queryKeys.finance.accounts.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) {
        throw new Error('Account id is required');
      }
      const response = await client.api.finance.accounts.get.$get({ query: { id } });
      return financeAccountSchema.parse(await response.json());
    },
  });
}

/**
 * What the books hold for an account, which is what gets matched to the bank. It leaves out
 * excluded transactions, so it can differ from the balance on the account.
 */
export function useAccountLedgerBalance(id: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.accounts.ledger(id),
    enabled: Boolean(id),
    queryFn: async () => {
      const response = await client.api.finance.ledger.accounts[':id'].$get({ param: { id } });
      return accountLedgerSchema.parse(await response.json()).balance;
    },
  });
}

export function useCreateAccount() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: AccountCreateInput) => {
      await client.api.finance.accounts.create.$post({ json });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.accounts.all });
    },
  });
}

export function useUpdateAccount(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: { archived?: boolean; name?: string; type?: string }) => {
      await client.api.finance.accounts.update.$post({ json: { id, ...change } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}

export function useDeleteAccount(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await client.api.finance.accounts.delete.$post({ json: { id } });
    },
    // Removed rather than refetched, so the screen being left does not flash an error.
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: queryKeys.finance.accounts.detail(id) });
      queryClient.removeQueries({ queryKey: queryKeys.finance.accounts.ledger(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.accounts.all });
    },
  });
}

/** Posts one dated adjustment that closes the gap to the bank; nothing already recorded changes. */
export function useFixBalance(accountId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    // A lost reply must not post the adjustment twice.
    retry: false,
    mutationFn: async ({ date, targetBalance }: { date: string; targetBalance: number }) => {
      await client.api.finance.ledger.adjustment.$post({
        json: { accountId, date, force: true, targetBalance },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}
