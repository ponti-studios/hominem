import {
  Alert,
  AlertDescription,
  AlertTitle,
  EmptyState,
  Spinner,
} from '@ponti-studios/ui/feedback';
import { Button, Card, CardContent } from '@ponti-studios/ui/primitives';
import { AlertTriangle, Building2, CreditCard, Eye, EyeOff, RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, data } from 'react-router';

import { StatusLabel } from '~/components/design';
import { PageHeader } from '~/components/design/page-header';
import { MatchBankDialog } from '~/modules/finance/components/accounts/match-bank-dialog';
import { useAllAccounts } from '~/modules/finance/hooks/use-finance-data';
import { matchStatus } from '~/modules/finance/lib/match';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/accounts';

export async function loader({ request }: Route.LoaderArgs) {
  const finance = createFinanceServerClient(request);

  const [accounts, reconcile] = await Promise.all([
    finance.accounts.all
      .$get({ query: {} })
      .then((r) => r.json())
      .catch(() => ({ accounts: [] })),
    finance.ledger.reconcile
      .$get()
      .then((r) => r.json())
      .catch(() => null),
  ]);

  // What the ledger holds for each account, and when it was last matched to the bank.
  const matches = (reconcile?.staleness ?? []).map((entry) => ({
    accountId: entry.accountId,
    ledger: entry.balance,
    lastMatched: entry.lastReconciled,
  }));

  return { accounts: accounts.accounts, matches };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get('intent') !== 'match')
    return data({ ok: false as const, error: 'Unknown action.' }, { status: 400 });

  const accountId = String(form.get('accountId') ?? '');
  const balance = Number(form.get('balance'));
  if (!accountId || !Number.isFinite(balance)) {
    return data({ ok: false as const, error: 'Enter your bank’s balance.' }, { status: 400 });
  }

  // Matching twice in a day is fine: each one closes the gap that's left.
  const response = await createFinanceServerClient(request).ledger.adjustment.$post({
    json: { accountId, targetBalance: balance, force: true },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : 'Couldn’t match this account.';
    return data({ ok: false as const, error: message }, { status: 400 });
  }
  return { ok: true as const };
}

function AccountRow({
  account,
  lastMatched,
  onMatch,
}: {
  account: ReturnType<typeof useAllAccounts>['accounts'][number];
  /** `undefined` when the ledger has no entry for this account. */
  lastMatched: string | null | undefined;
  onMatch?: () => void;
}) {
  const [isBalanceVisible, setIsBalanceVisible] = useState(true);

  const typeIcon =
    account.accountType.toLowerCase() === 'credit' ? (
      <CreditCard className="size-4" aria-hidden />
    ) : (
      <Building2 className="size-4" aria-hidden />
    );

  const status = lastMatched === undefined ? null : matchStatus(lastMatched, new Date());

  return (
    <div className="relative grid gap-3 border-b border-border-subtle px-4 py-4 transition-colors last:border-b-0 hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="rounded-lg border border-border bg-accent-subtle p-2 text-primary">
          {typeIcon}
        </div>
        <div className="min-w-0">
          {/* The link's ::after covers the row, so a click anywhere opens the account. */}
          <Link
            to={`/finance/accounts/${account.id}`}
            className="block truncate font-medium text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {account.name}
          </Link>
          {account.archived ? (
            <p className="body-3 truncate text-muted-foreground">Archived</p>
          ) : status ? (
            <StatusLabel tone={status.tone}>{status.label}</StatusLabel>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <div className="min-w-0 sm:text-right">
          <p className="text-base font-semibold tabular-nums text-foreground">
            {account.currentBalance != null
              ? isBalanceVisible
                ? formatCurrency(Number(account.currentBalance), account.currencyCode)
                : '••••••'
              : '—'}
          </p>
          {onMatch ? (
            <button
              className="relative z-10 text-[13px] text-accent-foreground hover:underline"
              onClick={onMatch}
              type="button"
            >
              Match bank
            </button>
          ) : null}
        </div>
        <Button
          className="relative z-10"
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
    </div>
  );
}

export default function AccountsPage({ loaderData }: Route.ComponentProps) {
  const { accounts: initialAccounts, matches } = loaderData;
  const matchByAccount = new Map(matches.map((entry) => [entry.accountId, entry]));
  const [matchingId, setMatchingId] = useState<string | null>(null);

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
  const matchingAccount = sortedAccounts.find((account) => account.id === matchingId);
  const matchingEntry = matchingId ? matchByAccount.get(matchingId) : undefined;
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
            <CardContent className="p-0">
              {activeAccounts.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  lastMatched={matchByAccount.get(account.id)?.lastMatched}
                  onMatch={
                    matchByAccount.has(account.id) ? () => setMatchingId(account.id) : undefined
                  }
                />
              ))}
              {activeAccounts.length === 0 ? (
                <p className="body-3 px-4 py-4 text-muted-foreground sm:px-5">
                  Every account is archived.
                </p>
              ) : null}
              {showArchived
                ? archivedAccounts.map((account) => (
                    <AccountRow
                      key={account.id}
                      account={account}
                      lastMatched={matchByAccount.get(account.id)?.lastMatched}
                    />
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
      {matchingAccount && matchingEntry ? (
        <MatchBankDialog
          account={matchingAccount}
          ledger={matchingEntry.ledger}
          onMatched={() => allAccountsQuery.refetch()}
          onOpenChange={(open) => !open && setMatchingId(null)}
          open
          key={matchingAccount.id}
        />
      ) : null}
    </div>
  );
}
