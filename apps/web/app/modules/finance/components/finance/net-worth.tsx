import type { AccountListOutput } from '@hominem/rpc/finance';

import { SectionCard } from '~/components/design';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { totalsByCurrency } from '~/modules/finance/lib/overview';

/** The headline number, one per currency. The currency with the most accounts leads. */
export function NetWorth({ accounts }: { accounts: AccountListOutput['accounts'] }) {
  const totals = totalsByCurrency(accounts.filter((account) => account.includeInNetWorth));
  if (totals.length === 0) return null;

  return (
    <SectionCard className="p-5 sm:p-7">
      <h2 className="text-[13px] font-medium text-muted-foreground">Net worth</h2>
      <ul className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
        {totals.map((total) => (
          <li
            key={total.currencyCode}
            className="text-4xl font-semibold tracking-tight text-foreground tabular-nums"
          >
            {formatCurrency(total.cents / 100, total.currencyCode)}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
