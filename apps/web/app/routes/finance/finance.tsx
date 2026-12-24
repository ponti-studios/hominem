import { Button } from '@ponti-studios/ui/primitives';
import { Link } from 'react-router';

import { PageHeader } from '~/components/design/page-header';
import { FinanceOverview } from '~/modules/finance/components/finance/finance-overview';
import { TransactionsCard } from '~/modules/finance/components/transactions/transactions-card';
import { useFinanceAccounts } from '~/modules/finance/hooks/use-finance-data';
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

export { shouldRevalidate } from '~/modules/finance/lib/revalidate';

export default function TransactionsPage({ loaderData }: Route.ComponentProps) {
  const {
    accounts: initialAccounts,
    transactions: initialTransactions,
    archivedAccountIds,
  } = loaderData;
  const { accountsMap } = useFinanceAccounts({ initialData: initialAccounts });

  return (
    <div className="space-y-4">
      <PageHeader title="Finance" />
      <FinanceOverview accounts={[...accountsMap.values()]} archivedAccountIds={archivedAccountIds}>
        <TransactionsCard
          title="Transactions"
          headerAction={
            <Button asChild size="sm" variant="outline">
              <Link to="/finance/transactions" viewTransition>
                All transactions
              </Link>
            </Button>
          }
          index={3}
          initialAccounts={initialAccounts}
          initialTransactions={initialTransactions}
        />
      </FinanceOverview>
    </div>
  );
}
