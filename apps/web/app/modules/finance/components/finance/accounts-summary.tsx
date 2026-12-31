import type { AccountListOutput } from '@hominem/rpc/finance';
import { List, ListHeader } from '@ponti-studios/ui/data-display';
import { SectionCard } from '@ponti-studios/ui/layout';
import { Button } from '@ponti-studios/ui/primitives';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

import { RowLink } from '~/components/design/lists';
import { AccountName } from '~/modules/finance/components/accounts/account-name';
import { labelCardCredit } from '~/modules/finance/lib/match';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { groupAccounts, totalsByCurrency } from '~/modules/finance/lib/overview';

type Account = AccountListOutput['accounts'][number];

function formatTotals(totals: ReturnType<typeof totalsByCurrency>, accountType: string) {
  return totals
    .map(({ cents, currencyCode }) =>
      labelCardCredit(formatCurrency(cents / 100, currencyCode), cents, accountType),
    )
    .join(' · ');
}

/**
 * Archived accounts get no row, but their money still counts in the totals, so a footnote says
 * so whenever rows don't add up to the figure above them.
 */
export function AccountsSummary({
  accounts,
  archivedIds,
}: {
  accounts: Account[];
  archivedIds: string[];
}) {
  if (accounts.length === 0) return null;
  const archived = new Set(archivedIds);
  const archivedCount = accounts.filter((account) => archived.has(account.id)).length;
  const visibleGroups = groupAccounts(accounts).map((group) => {
    const visible = group.accounts.filter((account) => !archived.has(account.id));
    return { group, visible, shown: visible.slice(0, 2), hidden: Math.max(0, visible.length - 2) };
  });
  const hiddenCount = visibleGroups.reduce((sum, entry) => sum + entry.hidden, 0);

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
        count={accounts.length - archivedCount}
        title="Accounts"
      />
      {visibleGroups.map(({ group, visible, shown }) => (
        <div key={group.label} className="border-b border-border last:border-b-0">
          <div className="flex items-center justify-between gap-4 bg-muted/40 px-4 py-2 text-[13px] sm:px-5">
            <h3 className="font-medium text-muted-foreground">{group.label}</h3>
            <span className="font-medium text-foreground tabular-nums">
              {formatTotals(group.totals, group.accounts[0]?.accountType ?? '')}
            </span>
          </div>
          {visible.length > 0 ? (
            <List.Items ariaLabel={`${group.label} accounts`}>
              {shown.map((account) => (
                <li key={account.id}>
                  <RowLink
                    to={`/finance/accounts/${account.id}`}
                    title={<AccountName name={account.name} type={account.accountType} />}
                    trailing={
                      <span className="shrink-0 text-right text-foreground">
                        {labelCardCredit(
                          formatCurrency(account.balanceCents / 100, account.currencyCode),
                          account.balanceCents,
                          account.accountType,
                        )}
                      </span>
                    }
                  />
                </li>
              ))}
            </List.Items>
          ) : null}
        </div>
      ))}
      {hiddenCount > 0 ? (
        <Link
          className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:px-5"
          to="/finance/accounts"
          viewTransition
        >
          <span>{hiddenCount} more accounts</span>
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ) : null}
      {archivedCount > 0 ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground sm:px-5">
          Totals include {archivedCount} archived {archivedCount === 1 ? 'account' : 'accounts'}.
        </p>
      ) : null}
    </SectionCard>
  );
}
