import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { List, ListHeader, SectionCard } from '~/components/design';
import { TransactionFilters } from '~/modules/finance/components/finance/transaction-filters';
import { TransactionsList } from '~/modules/finance/components/transactions/transactions-list';
import {
  type FilterArgs,
  useFinanceAccounts,
  useFinanceTransactions,
} from '~/modules/finance/hooks/use-finance-data';
import { useSelectedAccount } from '~/modules/finance/hooks/use-selected-account';
import { useSort } from '~/modules/finance/hooks/use-sort';

type Props = {
  /** Pins the card to one account; the filters then leave the account out. */
  accountId?: string;
  /** Server-loaded rows for the unfiltered first page. */
  initialTransactions?: TransactionListOutput;
  initialAccounts?: AccountListOutput;
  headerAction?: ReactNode;
  index?: number;
};

/**
 * Overview's transactions card: search, date filters, sorting, day groups and paging. It can
 * stand alone or be pinned to one account.
 */
export function TransactionsCard({
  accountId,
  initialTransactions,
  initialAccounts,
  headerAction,
  index,
}: Props) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { selectedAccounts } = useSelectedAccount();
  const [currentFilters, setCurrentFilters] = useState<FilterArgs>({});
  const [searchValue, setSearchValue] = useState(() => searchParams.get('search') ?? '');
  const [page, setPage] = useState(0);
  const [limit] = useState(25);

  const { sortOptions, isDefaultSort, addSortOption, updateSortOption, removeSortOption } = useSort(
    { initialSortOptions: [{ field: 'date', direction: 'desc' }] },
  );

  // A pinned card has its own search; only the shared one reads the URL.
  useEffect(() => {
    if (accountId) return;
    setSearchValue(searchParams.get('search') ?? '');
    setPage(0);
  }, [accountId, searchParams]);

  const {
    accountsMap,
    isLoading: accountsLoading,
    error: accountsError,
    refetch: refetchAccounts,
  } = useFinanceAccounts(initialAccounts ? { initialData: initialAccounts } : {});

  const accountIds = accountId
    ? [accountId]
    : selectedAccounts.length > 0
      ? selectedAccounts
      : undefined;
  const filters = {
    ...currentFilters,
    description: searchValue || undefined,
    accountIds,
  };

  // Cursor paging has no random access, so a new filter set restarts at the first page.
  useEffect(() => {
    setPage(0);
  }, [currentFilters, searchValue, selectedAccounts, sortOptions]);

  const {
    transactions,
    isLoading: transactionsLoading,
    error: transactionsError,
    refetch: refetchTransactions,
    totalTransactions,
  } = useFinanceTransactions({
    filters,
    sortOptions,
    page,
    limit,
    ...(initialTransactions ? { initialData: initialTransactions } : {}),
  });

  const loading = (accountId ? false : accountsLoading) || transactionsLoading;
  const error = (accountId ? null : accountsError) || transactionsError;

  useEffect(() => {
    if (accountId) return;
    if (searchParams.has('search') && !transactionsLoading) {
      document
        .getElementById('transaction-filters')
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, [accountId, searchParams, searchValue, transactionsLoading]);

  const refreshData = () => {
    refetchAccounts();
    refetchTransactions();
  };

  const totalPages = limit > 0 ? Math.ceil(totalTransactions / limit) : 0;
  const errorMessage =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : error
          ? 'An unknown error occurred'
          : null;

  return (
    <SectionCard {...(index === undefined ? {} : { index })}>
      <ListHeader action={headerAction} count={totalTransactions} title="Transactions" />
      <TransactionFilters
        id="transaction-filters"
        accountsMap={accountsMap}
        accountsLoading={accountsLoading}
        accountLocked={Boolean(accountId)}
        filters={currentFilters}
        onFiltersChange={setCurrentFilters}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        sortOptions={sortOptions || []}
        isDefaultSort={isDefaultSort}
        addSortOption={addSortOption}
        updateSortOption={updateSortOption}
        removeSortOption={removeSortOption}
        onRefresh={refreshData}
        loading={loading}
      />
      <TransactionsList
        loading={loading}
        error={errorMessage}
        transactions={transactions}
        groupedByDay={sortOptions[0]?.field === 'date'}
        onOpen={(transactionId) => {
          // The Transactions page opens the drawer for the id in its URL.
          const params = new URLSearchParams({ transactionId });
          if (accountId) params.set('account', accountId);
          void navigate(`/finance/transactions?${params}`, { viewTransition: true });
        }}
      />
      {!loading && !errorMessage && totalPages > 1 ? (
        <List.Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
      ) : null}
    </SectionCard>
  );
}
