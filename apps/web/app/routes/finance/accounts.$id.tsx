import { queryKeys } from '@hominem/rpc/react';
import { Alert, AlertDescription, AlertTitle } from '@ponti-studios/ui/feedback';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { data, redirect, useParams } from 'react-router';

import { PageHeader } from '~/components/design/page-header';
import { AccountHeader } from '~/modules/finance/components/accounts/account-header';
import { AccountSpendingChart } from '~/modules/finance/components/accounts/account-spending-chart';
import { FixBalanceDialog } from '~/modules/finance/components/accounts/fix-balance-dialog';
import { TransactionsCard } from '~/modules/finance/components/transactions/transactions-card';
import { useAccountById } from '~/modules/finance/hooks/use-finance-data';
import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

import type { Route } from './+types/accounts.$id';

export async function loader({ request, params }: Route.LoaderArgs) {
  const { id } = params;
  if (!id) {
    return redirect('/finance/accounts');
  }

  const finance = createFinanceServerClient(request);

  const [account, reconcile] = await Promise.all([
    finance.accounts.get.$get({ query: { id } }).then((r) => r.json()),
    finance.ledger.reconcile
      .$get()
      .then((r) => r.json())
      .catch(() => null),
  ]);

  // What the ledger holds for this account: the plain sum of its transactions.
  const ledger = reconcile?.staleness.find((entry) => entry.accountId === id)?.balance ?? null;

  return {
    account,
    ledger,
  };
}

export { shouldRevalidate } from '~/modules/finance/lib/revalidate';

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get('intent') !== 'fix-balance')
    return data({ ok: false as const, error: 'Unknown action.' }, { status: 400 });

  const accountId = String(form.get('accountId') ?? '');
  const balance = Number(form.get('balance'));
  if (!accountId || !Number.isFinite(balance)) {
    return data({ ok: false as const, error: 'Enter your bank’s balance.' }, { status: 400 });
  }

  // Fixing twice in a day is fine: each one closes the gap that's left.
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
        : 'Couldn’t fix this balance.';
    return data({ ok: false as const, error: message }, { status: 400 });
  }
  return { ok: true as const };
}

export default function AccountDetailsPage({ loaderData }: Route.ComponentProps) {
  const { id } = useParams();
  const accountId = id ?? '';
  const { account: initialAccount, ledger } = loaderData;
  const queryClient = useQueryClient();
  const [fixing, setFixing] = useState(false);

  const {
    account,
    isLoading,
    error: hasError,
    refetch: refetchAccount,
  } = useAccountById(accountId, initialAccount ? { initialData: initialAccount } : undefined);

  const refreshData = async () => {
    await Promise.all([
      refetchAccount(),
      queryClient.invalidateQueries({ queryKey: queryKeys.finance.transactions.all }),
    ]);
  };

  const placeholderHeader = <PageHeader title="Account" />;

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
            {hasError instanceof Error ? hasError.message : 'Failed to load account data'}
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
        onFixBalance={ledger === null ? undefined : () => setFixing(true)}
      />
      {fixing && ledger !== null ? (
        <FixBalanceDialog
          account={account}
          ledger={ledger}
          onFixed={refreshData}
          onOpenChange={setFixing}
          open
        />
      ) : null}

      <AccountSpendingChart accountId={accountId} />

      <TransactionsCard accountId={accountId} title="Transactions" />
    </div>
  );
}
