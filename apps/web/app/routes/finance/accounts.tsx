import {
  Alert,
  AlertDescription,
  AlertTitle,
  EmptyState,
  Spinner,
} from '@ponti-studios/ui/feedback';
import { Button, Card, CardContent } from '@ponti-studios/ui/primitives';
import { AlertTriangle, Building2, CreditCard, RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { PageHeader } from '~/components/design/page-header';
import { cn } from '~/lib/utils';
import { useAllAccounts } from '~/modules/finance/hooks/use-finance-data';
import { labelCardCredit } from '~/modules/finance/lib/match';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/accounts';

export async function loader({ request }: Route.LoaderArgs) {
  const accounts = await createFinanceServerClient(request)
    .accounts.all.$get({ query: {} })
    .then((r) => r.json())
    .catch(() => ({ accounts: [] }));

  return { accounts: accounts.accounts };
}

type Account = ReturnType<typeof useAllAccounts>['accounts'][number];

function AccountRow({ account }: { account: Account }) {
  const typeIcon =
    account.accountType.toLowerCase() === 'credit' ? (
      <CreditCard className="size-4" aria-hidden />
    ) : (
      <Building2 className="size-4" aria-hidden />
    );

  return (
    <div
      className={cn(
        'relative flex items-center justify-between gap-4 border-b border-border-subtle px-4 py-4 transition-colors last:border-b-0 hover:bg-muted/50 sm:px-5',
        account.archived && 'opacity-60',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="rounded-lg border border-border bg-accent-subtle p-2 text-primary">
          {typeIcon}
        </div>
        {/* The link's ::after covers the row, so a click anywhere opens the account. */}
        <Link
          to={`/finance/accounts/${account.id}`}
          className="block truncate font-medium text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        >
          {account.name}
        </Link>
      </div>
      <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">
        {account.currentBalance != null
          ? labelCardCredit(
              formatCurrency(Number(account.currentBalance), account.currencyCode),
              Number(account.currentBalance),
              account.accountType,
            )
          : '—'}
      </p>
    </div>
  );
}

function splitAccounts(accounts: Account[]) {
  const sortedAccounts = [...accounts].sort((a, b) => a.name.localeCompare(b.name));
  return {
    activeAccounts: sortedAccounts.filter((account) => !account.archived),
    archivedAccounts: sortedAccounts.filter((account) => account.archived),
  };
}

function AccountsHeader({ isLoading, onRefresh }: { isLoading: boolean; onRefresh: () => void }) {
  return (
    <PageHeader
      title="Accounts"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={isLoading}>
            <RefreshCcw className="size-4" aria-hidden />
            Refresh
          </Button>
        </div>
      }
    />
  );
}

function AccountsFeedback({
  isLoading,
  hasAccounts,
  errorMessage,
}: {
  isLoading: boolean;
  hasAccounts: boolean;
  errorMessage: string | null;
}) {
  return (
    <>
      {errorMessage ? (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Error loading data</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="md" />
        </div>
      ) : null}

      {!isLoading && !hasAccounts && !errorMessage ? (
        <EmptyState
          variant="dashed"
          title="No accounts yet"
          description="Accounts you add will appear here."
          icon={<Building2 className="size-5" aria-hidden />}
        />
      ) : null}
    </>
  );
}

function AccountsList({
  activeAccounts,
  archivedAccounts,
}: {
  activeAccounts: Account[];
  archivedAccounts: Account[];
}) {
  const [showArchived, setShowArchived] = useState(false);

  return (
    <div>
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {activeAccounts.map((account) => (
            <AccountRow key={account.id} account={account} />
          ))}
          {activeAccounts.length === 0 ? (
            <p className="body-3 px-4 py-4 text-muted-foreground sm:px-5">
              Every account is archived.
            </p>
          ) : null}
          {showArchived
            ? archivedAccounts.map((account) => <AccountRow key={account.id} account={account} />)
            : null}
        </CardContent>
      </Card>
      {archivedAccounts.length > 0 ? (
        <Button
          className="mt-3"
          variant="ghost"
          size="sm"
          aria-expanded={showArchived}
          onClick={() => setShowArchived(!showArchived)}
        >
          {showArchived ? 'Hide archived' : `Show archived (${archivedAccounts.length})`}
        </Button>
      ) : null}
    </div>
  );
}

export default function AccountsPage({ loaderData }: Route.ComponentProps) {
  const { accounts: initialAccounts } = loaderData;

  const allAccountsQuery = useAllAccounts({
    initialData: {
      accounts: initialAccounts,
    },
  });

  const isLoading = allAccountsQuery.isLoading;
  const hasAccounts = allAccountsQuery.accounts.length > 0;
  const errorMessage = allAccountsQuery.error
    ? allAccountsQuery.error.message || 'Failed to load banking data'
    : null;
  const { activeAccounts, archivedAccounts } = splitAccounts(allAccountsQuery.accounts);

  return (
    <div className="space-y-6">
      <AccountsHeader isLoading={isLoading} onRefresh={() => allAccountsQuery.refetch()} />
      <AccountsFeedback
        isLoading={isLoading}
        hasAccounts={hasAccounts}
        errorMessage={errorMessage}
      />
      {hasAccounts ? (
        <AccountsList activeAccounts={activeAccounts} archivedAccounts={archivedAccounts} />
      ) : null}
    </div>
  );
}
