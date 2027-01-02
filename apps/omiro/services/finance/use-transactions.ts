import type {
  TransactionBatchAction,
  TransactionCreateInput,
  TransactionEditInput,
  TransactionListOutput,
} from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import {
  financeTransactionSchema,
  merchantRulesSchema,
  transactionOptionsSchema,
  transactionPageSchema,
  type FinanceTransaction,
} from './finance-schema';

const PAGE_SIZE = '50';
// The most rows the API changes in one go.
const MAX_SELECTION = 5000;

/** The list filters the API understands. */
export interface TransactionListQuery {
  accountIds?: string[];
  categoryName?: string;
  dateFrom?: string;
  dateTo?: string;
  excluded?: 'true';
  max?: string;
  min?: string;
  search?: string;
  sort?: 'oldest' | 'biggest' | 'smallest';
  tagIds?: string;
  transactionType?: 'income' | 'expense' | 'transfer';
  uncategorizedOnly?: 'true';
}

export function useTransactionPages(query: TransactionListQuery) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.finance.transactions.paged({ ...query }),
    initialPageParam: '',
    // The last results stay up while the next filter loads.
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const response = await client.api.finance.transactions.list.$get({
        query: { ...query, limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
      });
      return transactionPageSchema.parse(await response.json());
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** Every transaction the filters match, not only the pages that have loaded. */
export function useSelectAllTransactions() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (query: TransactionListQuery) => {
      const ids: string[] = [];
      let cursor: string | null = null;
      do {
        const response: { json: () => Promise<unknown> } =
          await client.api.finance.transactions.list.$get({
            query: { ...query, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          });
        const page = transactionPageSchema.parse(await response.json());
        ids.push(...page.data.map(({ id }) => id));
        if (ids.length > MAX_SELECTION) {
          throw new Error(`Select fewer than ${MAX_SELECTION.toLocaleString('en-US')} at once.`);
        }
        cursor = page.nextCursor;
      } while (cursor);
      return ids;
    },
  });
}

function findLoaded(queryClient: QueryClient, id: string) {
  const lists = queryClient.getQueriesData<InfiniteData<TransactionListOutput>>({
    queryKey: queryKeys.finance.transactions.pages,
  });
  for (const [, list] of lists) {
    for (const page of list?.pages ?? []) {
      const found = page.data.find((transaction) => transaction.id === id);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

export function useTransaction(id: string | null | undefined) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery<FinanceTransaction>({
    queryKey: queryKeys.finance.transactions.detail(id ?? ''),
    enabled: Boolean(id),
    // The tapped row shows at once; the age makes it refetch.
    initialData: () => (id ? findLoaded(queryClient, id) : undefined),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!id) {
        throw new Error('Transaction id is required');
      }
      const response = await client.api.finance.transactions.get.$get({ query: { id } });
      return financeTransactionSchema.parse(await response.json());
    },
  });
}

/** The categories and tags a transaction can be given. */
export function useTransactionOptions() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.transactions.options,
    queryFn: async () => {
      const response = await client.api.finance.transactions.options.$get();
      return transactionOptionsSchema.parse(await response.json());
    },
  });
}

/** Which category each merchant was last given, for suggestions. */
export function useMerchantRules() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.rulings.current,
    queryFn: async () => {
      const response = await client.api.finance.rulings.current.$get();
      return merchantRulesSchema.parse(await response.json()).rulebook?.merchantRules ?? [];
    },
  });
}

export function useCreateTransaction() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    // A lost reply must not add the transaction twice.
    retry: false,
    mutationFn: async (json: TransactionCreateInput) => {
      await client.api.finance.transactions.create.$post({ json });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}

export interface TransactionChange {
  /** What to send. A category goes on its own, because the API also learns it for the merchant. */
  send: TransactionEditInput | { categoryId: string };
  /** The same change as the screen shows it. */
  show: Partial<FinanceTransaction>;
}

export function useEditTransaction(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ send }: TransactionChange) => {
      const { transactions } = client.api.finance;
      if (send.categoryId) {
        const action = { action: 'category' as const, categoryId: send.categoryId };
        await transactions.batch.$post({ json: { ids: [id], action } });
        return;
      }
      await transactions.update.$post({ json: { id, data: send } });
    },
    onSuccess: (_, { show }) => {
      queryClient.setQueryData<FinanceTransaction>(
        queryKeys.finance.transactions.detail(id),
        (current) => current && { ...current, ...show },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}

export function useBatchTransactions() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: { action: TransactionBatchAction; ids: string[] }) => {
      await client.api.finance.transactions.batch.$post({ json });
    },
    // Not awaited, and deleted rows are dropped first: an open transaction closes before the
    // lists reload, and never asks for itself again.
    onSuccess: (_, { action, ids }) => {
      if (action.action === 'delete') {
        for (const id of ids) {
          queryClient.removeQueries({ queryKey: queryKeys.finance.transactions.detail(id) });
        }
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}
