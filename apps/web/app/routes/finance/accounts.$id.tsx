import { Alert, AlertDescription, AlertTitle } from '@ponti-studios/ui/feedback';
import { RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { redirect, useParams } from 'react-router';

import { ListHeader, SectionCard } from '~/components/design';
import { BackLink } from '~/components/design/detail';
import { PageHeader } from '~/components/design/page-header';
import { AccountHeader } from '~/modules/finance/components/accounts/account-header';
import { AccountSpendingChart } from '~/modules/finance/components/accounts/account-spending-chart';
import { TransactionsList } from '~/modules/finance/components/transactions/transactions-list';
import { useAccountById, useFinanceTransactions } from '~/modules/finance/hooks/use-finance-data';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/accounts.$id';

export async function loader({ request, params }: Route.LoaderArgs) {
  const { id } = params;
  if (!id) {
    return redirect('/finance/accounts');
  }

  const finance = createFinanceServerClient(request);

  const [account, transactionsResult] = await Promise.all([
    finance.accounts.get.$get({ query: { id } }).then((r) => r.json()),
    finance.transactions.list.$get({ query: { account: id, limit: '50' } }).then((r) => r.json()),
  ]);

  return {
    account,
    transactionsResult,
  };
}

export default function AccountDetailsPage({ loaderData }: Route.ComponentProps) {
  const { id } = useParams();
  const accountId = id ?? '';
  const { account: initialAccount, transactionsResult: initialTransactionsResult } = loaderData;
  const [isBalanceVisible, setIsBalanceVisible] = useState(true);

  const {
    account,
    isLoading: accountLoading,
    error: accountError,
    refetch: refetchAccount,
  } = useAccountById(accountId, initialAccount ? { initialData: initialAccount } : undefined);

  const {
    transactions,
    isLoading: transactionsLoading,
    error: transactionsError,
    refetch: refetchTransactions,
  } = useFinanceTransactions({
    filters: { accountId },
    limit: 50,
    initialData: initialTransactionsResult,
  });

  const isLoading = accountLoading || transactionsLoading;
  const hasError = accountError || transactionsError;

  const refreshData = async () => {
    await Promise.all([refetchAccount(), refetchTransactions()]);
  };

  const placeholderHeader = (
    <PageHeader
      back={<BackLink to="/finance/accounts" label="Accounts" />}
      eyebrow="Accounts"
      title="Account"
    />
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        {placeholderHeader}
        <div className="text-center space-y-4">
          <RefreshCcw className="size-8 mx-auto text-muted-foreground" />
          <p className="text-muted-foreground">Loading account details...</p>
        </div>
      </div>
    );
  }

  if (hasError) {
    return (
      <div className="space-y-6">
        {placeholderHeader}
        <Alert variant="destructive">
          <AlertTitle>Error Loading Account</AlertTitle>
          <AlertDescription>
            {accountError instanceof Error
              ? accountError.message
              : transactionsError instanceof Error
                ? transactionsError.message
                : 'Failed to load account data'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="space-y-6">
        {placeholderHeader}
        <Alert>
          <AlertTitle>Account Not Found</AlertTitle>
          <AlertDescription>
            The account you're looking for doesn't exist or has been removed.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AccountHeader
        account={account}
        isBalanceVisible={isBalanceVisible}
        onToggleBalance={() => setIsBalanceVisible(!isBalanceVisible)}
        onRefresh={refreshData}
        isLoading={isLoading}
      />

      <AccountSpendingChart accountId={accountId} />

      <SectionCard>
        <ListHeader count={initialTransactionsResult.filteredCount} title="Transactions" />
        <TransactionsList
          loading={transactionsLoading}
          error={transactionsError}
          transactions={
            transactions.length > 0 ? transactions : (initialTransactionsResult.data ?? [])
          }
        />
      </SectionCard>
    </div>
  );
}
