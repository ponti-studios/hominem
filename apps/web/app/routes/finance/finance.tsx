import { Button } from '@ponti-studios/ui/primitives';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { List, ListHeader, SectionCard } from '~/components/design';
import { PageHeader } from '~/components/design/page-header';
import { FinanceOverview } from '~/modules/finance/components/finance/finance-overview';
import { TransactionFilters } from '~/modules/finance/components/finance/transaction-filters';
import { TransactionsList } from '~/modules/finance/components/transactions/transactions-list';
import {
  type FilterArgs,
  useFinanceAccounts,
  useFinanceTransactions,
} from '~/modules/finance/hooks/use-finance-data';
import { useSelectedAccount } from '~/modules/finance/hooks/use-selected-account';
import { useSort } from '~/modules/finance/hooks/use-sort';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/finance';

export async function loader({ request }: Route.LoaderArgs) {
  const finance = createFinanceServerClient(request);

  const [accountsRes, transactionsRes, archivedAccountIds] = await Promise.all([
    finance.accounts.list
      .$get({ query: {} })
      .then((r) => r.json())
      .catch(() => ({ accounts: [], count: 0, totalCount: 0 })),
    finance.transactions.list
      .$get({ query: { limit: '25' } })
      .then((r) => r.json())
      .catch(() => ({
        data: [],
        filteredCount: 0,
        totalUserCount: 0,
        nextCursor: null,
      })),
    // The account list is the same one MCP returns, which leaves archiving out.
    finance.accounts.all
      .$get()
      .then((r) => r.json())
      .then(({ accounts }) =>
        accounts.filter((account) => account.archived).map((account) => account.id),
      )
      .catch((): string[] => []),
  ]);

  return {
    accounts: accountsRes,
    transactions: transactionsRes,
    archivedAccountIds,
  };
}

export default function TransactionsPage({ loaderData }: Route.ComponentProps) {
  const {
    accounts: initialAccounts,
    transactions: initialTransactions,
    archivedAccountIds,
  } = loaderData;
  const [searchParams] = useSearchParams();
  const { selectedAccounts } = useSelectedAccount();
  const [currentFilters, setCurrentFilters] = useState<FilterArgs>({});
  const [searchValue, setSearchValue] = useState(() => searchParams.get('search') ?? '');
  const [page, setPage] = useState(0);
  const [limit] = useState(25);

  const { sortOptions, isDefaultSort, addSortOption, updateSortOption, removeSortOption } = useSort(
    {
      initialSortOptions: [{ field: 'date', direction: 'desc' }],
    },
  );

  useEffect(() => {
    setSearchValue(searchParams.get('search') ?? '');
    setPage(0);
  }, [searchParams]);

  const {
    accountsMap,
    isLoading: accountsLoading,
    error: accountsError,
    refetch: refetchAccounts,
  } = useFinanceAccounts({
    initialData: initialAccounts,
  });

  const filters = {
    ...currentFilters,
    description: searchValue || undefined,
    accountIds: selectedAccounts.length > 0 ? selectedAccounts : undefined,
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
    initialData: initialTransactions,
  });

  const loading = accountsLoading || transactionsLoading;
  const error = accountsError || transactionsError;

  useEffect(() => {
    if (searchParams.has('search') && !transactionsLoading) {
      document
        .getElementById('transaction-filters')
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, [searchParams, searchValue, transactionsLoading]);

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
    <div className="space-y-6">
      <PageHeader title="Finance" />
      <FinanceOverview
        accounts={[...accountsMap.values()]}
        archivedAccountIds={archivedAccountIds}
      />

      <SectionCard index={3}>
        <ListHeader
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/finance/transactions" viewTransition>
                All transactions
              </Link>
            </Button>
          }
          count={totalTransactions}
          title="Transactions"
        />
        <TransactionFilters
          id="transaction-filters"
          accountsMap={accountsMap}
          accountsLoading={accountsLoading}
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
        />
        {!loading && !errorMessage && totalPages > 1 ? (
          <List.Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
        ) : null}
      </SectionCard>
    </div>
  );
}
