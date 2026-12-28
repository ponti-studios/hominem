import type {
  AccountAllOutput,
  AccountGetOutput,
  AccountListOutput,
  AccountWithTransactions,
  TransactionListOutput,
} from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import type { TransactionListQuery } from '~/modules/finance/hooks/use-transaction-filters';
import { useFinanceQuery } from '~/modules/finance/lib/api';

type RawAccountWithTransactions = {
  id: string;
  userId: string;
  name: string;
  accountType: AccountWithTransactions['accountType'];
  currencyCode: string;
  currentBalance: number | null;
  archived: boolean;
  transactions: AccountWithTransactions['transactions'];
};

function normalizeAccountWithTransactions(
  account: RawAccountWithTransactions,
): AccountWithTransactions {
  const normalized: AccountWithTransactions = {
    id: account.id,
    userId: account.userId,
    name: account.name,
    accountType: account.accountType,
    currencyCode: account.currencyCode,
    currentBalance: account.currentBalance,
    archived: account.archived,
    transactions: account.transactions,
  };

  return normalized;
}

interface UseFinanceAccountsOptions {
  initialData?: AccountListOutput;
}

export const useFinanceAccounts = ({ initialData }: UseFinanceAccountsOptions = {}) => {
  const { data, isLoading, error, refetch } = useFinanceQuery<AccountListOutput>(
    queryKeys.finance.accounts.list,
    ({ finance }) =>
      finance.accounts.list.$get({ query: { includeInactive: 'false' } }).then((r) => r.json()),
    initialData ? { initialData } : {},
  );

  const accountsData = data?.accounts;

  const accountsMap = useMemo(() => {
    return new Map((accountsData ?? []).map((account) => [account.id, account]));
  }, [accountsData]);

  return {
    data,
    isLoading,
    error,
    refetch,
    accountsMap,
  };
};

export function useAllAccounts(options?: { initialData?: AccountAllOutput }) {
  const allAccountsQuery = useFinanceQuery<AccountAllOutput>(
    queryKeys.finance.accounts.full,
    async ({ finance }) => {
      const data = await finance.accounts.all.$get({ query: {} }).then((r) => r.json());
      return {
        ...data,
        accounts: data.accounts.map((account) => normalizeAccountWithTransactions(account)),
      };
    },
    options?.initialData ? { initialData: options.initialData } : {},
  );

  const result = allAccountsQuery.data;

  return {
    isLoading: allAccountsQuery.isLoading,
    error: allAccountsQuery.error,
    refetch: allAccountsQuery.refetch,
    accounts: (result?.accounts ?? []).map(normalizeAccountWithTransactions),
  };
}

export function useAccountById(id: string, options?: { initialData?: AccountGetOutput }) {
  const accountQuery = useFinanceQuery<AccountGetOutput>(
    queryKeys.finance.accounts.detail(id),
    async ({ finance }) => {
      const data = await finance.accounts.get.$get({ query: { id } }).then((r) => r.json());
      return normalizeAccountWithTransactions(data);
    },
    {
      enabled: !!id,
      ...(options?.initialData ? { initialData: options.initialData } : {}),
    },
  );

  const account = accountQuery.data;

  return {
    ...accountQuery,
    account: account ? normalizeAccountWithTransactions(account) : undefined,
  };
}

export function useSetAccountArchived() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (json: { id: string; archived: boolean }) => {
      const response = await client.api.finance.accounts.update.$post({ json });
      if (!response.ok) throw new Error('Could not update the account');
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.accounts.all });
    },
  });
}

interface UseFinanceTransactionsOptions {
  query?: TransactionListQuery;
  page?: number;
  limit?: number;
  /** Server-loaded rows, good for the unfiltered first page only. */
  initialData?: TransactionListOutput;
}

export function useFinanceTransactions({
  query: filters = {},
  page = 0,
  limit = 25,
  initialData,
}: UseFinanceTransactionsOptions = {}) {
  const queryOptions: { staleTime: number; initialData?: TransactionListOutput } = {
    staleTime: 1 * 60 * 1000,
  };

  if (initialData && page === 0 && Object.keys(filters).length === 0) {
    queryOptions.initialData = initialData;
  }

  // Keyset paging has no random access: page N's cursor is the `nextCursor` the server issued for
  // page N-1. This stack belongs to one filter combination and resets when the filters change.
  const filterKey = JSON.stringify([filters, limit]);
  const [pagination, setPagination] = useState<{ key: string; cursors: (string | null)[] }>({
    key: filterKey,
    cursors: [null],
  });
  if (pagination.key !== filterKey) {
    setPagination({ key: filterKey, cursors: [null] });
  }
  const cursor = pagination.cursors[page] ?? undefined;

  const query = useFinanceQuery<TransactionListOutput>(
    queryKeys.finance.transactions.list({ filters, cursor, limit }),
    ({ finance }) =>
      finance.transactions.list
        .$get({ query: { ...filters, limit: String(limit), ...(cursor ? { cursor } : {}) } })
        .then((r) => r.json()),
    { ...queryOptions, enabled: page === 0 || cursor !== undefined },
  );

  const result = query.data;
  const nextCursor = result?.nextCursor;

  useEffect(() => {
    if (nextCursor === undefined) return;
    setPagination((prev) => {
      if (prev.key !== filterKey || prev.cursors[page + 1] === nextCursor) return prev;
      return { key: prev.key, cursors: [...prev.cursors.slice(0, page + 1), nextCursor] };
    });
  }, [nextCursor, page, filterKey]);

  return {
    transactions: Array.isArray(result?.data) ? result.data : [],
    totalTransactions: result?.filteredCount ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
