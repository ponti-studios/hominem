import {
  Alert,
  AlertDescription,
  AlertTitle,
  EmptyState,
  Spinner,
} from '@ponti-studios/ui/feedback';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@ponti-studios/ui/primitives';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCcw,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { PageHeader } from '~/components/design/page-header';
import { useAllAccounts } from '~/modules/finance/hooks/use-finance-data';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/accounts';

export async function loader({ request }: Route.LoaderArgs) {
  const finance = createFinanceServerClient(request);

  const data = await finance.accounts.all
    .$get({ query: {} })
    .then((r) => r.json())
    .catch(() => ({ accounts: [] }));

  return data;
}

function AccountRow({
  account,
}: {
  account: ReturnType<typeof useAllAccounts>['accounts'][number];
}) {
  const [isBalanceVisible, setIsBalanceVisible] = useState(true);

  const typeIcon =
    account.accountType.toLowerCase() === 'credit' ? (
      <CreditCard className="size-4" aria-hidden />
    ) : (
      <Building2 className="size-4" aria-hidden />
    );

  return (
    <div className="grid gap-3 border-b border-border-subtle px-4 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-6 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="rounded-lg border border-border bg-accent-subtle p-2 text-primary">
          {typeIcon}
        </div>
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{account.name}</p>
          <p className="body-3 truncate text-muted-foreground">
            {`${account.accountType.charAt(0).toUpperCase()}${account.accountType.slice(1)}`}
            {account.archived ? ' · Archived' : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <div className="min-w-0 sm:text-right">
          <p className="body-4 text-muted-foreground">Balance</p>
          <p className="font-mono text-base font-semibold tabular-nums text-foreground">
            {account.currentBalance != null
              ? isBalanceVisible
                ? formatCurrency(Number(account.currentBalance), account.currencyCode)
                : '••••••'
              : '—'}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsBalanceVisible(!isBalanceVisible)}
          aria-label={isBalanceVisible ? 'Hide balance' : 'Show balance'}
        >
          {isBalanceVisible ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
        </Button>
      </div>

      <Button className="w-full sm:w-auto" variant="outline" size="sm" asChild>
        <Link to={`/finance/accounts/${account.id}`}>
          <ExternalLink className="size-4" aria-hidden />
          Details
        </Link>
      </Button>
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
  const hasError = allAccountsQuery.error;
  const hasAccounts = (allAccountsQuery.accounts || []).length > 0;

  const [showArchived, setShowArchived] = useState(false);
  const sortedAccounts = [...(allAccountsQuery.accounts || [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const activeAccounts = sortedAccounts.filter((account) => !account.archived);
  const archivedAccounts = sortedAccounts.filter((account) => account.archived);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => allAccountsQuery.refetch()}
              disabled={isLoading}
            >
              <RefreshCcw className="size-4" aria-hidden />
              Refresh
            </Button>
          </div>
        }
      />

      {hasError ? (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Error loading data</AlertTitle>
          <AlertDescription>
            {allAccountsQuery.error?.message || 'Failed to load banking data'}
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="md" />
        </div>
      ) : null}

      {!isLoading && !hasAccounts && !hasError ? (
        <EmptyState
          variant="dashed"
          title="No accounts yet"
          description="Accounts you add will appear here."
          icon={<Building2 className="size-5" aria-hidden />}
        />
      ) : null}

      {hasAccounts ? (
        <div>
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border bg-muted/50 px-4 py-3 sm:px-5">
              <CardTitle className="body-3 uppercase tracking-wide text-muted-foreground">
                Account ledger
              </CardTitle>
            </CardHeader>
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
                ? archivedAccounts.map((account) => (
                    <AccountRow key={account.id} account={account} />
                  ))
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
      ) : null}
    </div>
  );
}
