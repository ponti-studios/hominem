import type { AccountListOutput } from '@hominem/rpc/finance';
import { SectionCard } from '@ponti-studios/ui/layout';

import { labelCardCredit } from '~/modules/finance/lib/match';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { groupAccounts, totalsByCurrency } from '~/modules/finance/lib/overview';

/** Money in each currency. Currencies don't add up, so the lead one is the big number. */
function formatTotals(totals: ReturnType<typeof totalsByCurrency>, accountType: string) {
  return totals
    .map(({ cents, currencyCode }) =>
      labelCardCredit(formatCurrency(cents / 100, currencyCode), cents, accountType),
    )
    .join(' · ');
}

/**
 * Net worth: the leading currency as one number, then each account group's total underneath.
 * The currency with the most accounts leads.
 */
export function NetWorth({ accounts }: { accounts: AccountListOutput['accounts'] }) {
  const included = accounts.filter((account) => account.includeInNetWorth);
  const [lead] = totalsByCurrency(included);
  if (!lead) return null;
  const groups = groupAccounts(included);

  return (
    <SectionCard className="flex flex-col gap-5 p-6 sm:p-8">
      <h2 className="text-[13px] font-medium text-muted-foreground">Net worth</h2>
      <p
        className={`text-4xl font-semibold tracking-tight tabular-nums xl:text-5xl ${lead.cents < 0 ? 'text-destructive-text' : 'text-foreground'}`}
      >
        {formatCurrency(lead.cents / 100, lead.currencyCode)}
      </p>
      <dl className="flex flex-col gap-2 text-sm tabular-nums">
        {groups.map((group) => (
          <div
            className="flex items-center justify-between gap-4 border-t border-border pt-2 first:border-t-0 first:pt-0"
            key={group.label}
          >
            <dt className="text-muted-foreground">{group.label}</dt>
            <dd className="text-right text-foreground">
              {formatTotals(group.totals, group.accounts[0]?.accountType ?? '')}
            </dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}
