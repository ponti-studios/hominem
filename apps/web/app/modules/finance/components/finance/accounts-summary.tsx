import type { AccountListOutput } from '@hominem/rpc/finance';
import { Button } from '@ponti-studios/ui/primitives';
import { Link } from 'react-router';

import { List, ListHeader, RowLink, SectionCard } from '~/components/design';
import { AccountName } from '~/modules/finance/components/accounts/account-name';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { groupAccounts, totalsByCurrency } from '~/modules/finance/lib/overview';

type Account = AccountListOutput['accounts'][number];

function formatTotals(totals: ReturnType<typeof totalsByCurrency>) {
  return totals.map((total) => formatCurrency(total.cents / 100, total.currencyCode)).join(' · ');
}

export function AccountsSummary({ accounts }: { accounts: Account[] }) {
  if (accounts.length === 0) return null;
  const netWorth = totalsByCurrency(accounts.filter((account) => account.includeInNetWorth));

  return (
    <SectionCard index={2}>
      <ListHeader
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/finance/accounts" viewTransition>
              All accounts
            </Link>
          </Button>
        }
        count={accounts.length}
        title="Accounts"
      />
      {netWorth.length > 0 ? (
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <p className="text-[13px] text-muted-foreground">Net worth</p>
          <p className="mt-0.5 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
            {formatTotals(netWorth)}
          </p>
        </div>
      ) : null}
      {groupAccounts(accounts).map((group) => (
        <div key={group.label} className="border-b border-border last:border-b-0">
          <div className="flex items-center justify-between gap-4 bg-muted/40 px-4 py-2 text-[13px] sm:px-5">
            <h3 className="font-medium text-muted-foreground">{group.label}</h3>
            {/* Lined up with the amounts below, which sit left of a chevron. */}
            <span className="pr-7 font-medium text-foreground tabular-nums">
              {formatTotals(group.totals)}
            </span>
          </div>
          <List.Items ariaLabel={`${group.label} accounts`}>
            {group.accounts.map((account) => (
              <li key={account.id}>
                <RowLink
                  to={`/finance/accounts/${account.id}`}
                  title={<AccountName name={account.name} type={account.accountType} />}
                  trailing={
                    <span className="shrink-0 text-right text-foreground">
                      {formatCurrency(account.balanceCents / 100, account.currencyCode)}
                    </span>
                  }
                />
              </li>
            ))}
          </List.Items>
        </div>
      ))}
    </SectionCard>
  );
}
