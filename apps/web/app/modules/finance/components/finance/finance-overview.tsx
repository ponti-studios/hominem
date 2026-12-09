import type { AccountListOutput } from '@hominem/rpc/finance';

import { AccountsSummary } from './accounts-summary';
import { MonthSummary } from './month-summary';
import { NetWorth } from './net-worth';
import { SpendingPace } from './spending-pace';

export function FinanceOverview({
  accounts,
  archivedAccountIds,
}: {
  accounts: AccountListOutput['accounts'];
  archivedAccountIds: string[];
}) {
  return (
    <section aria-label="Monthly financial overview" className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:[&>:only-child]:col-span-2">
        <NetWorth accounts={accounts} />
        <MonthSummary />
      </div>
      <AccountsSummary accounts={accounts} archivedIds={archivedAccountIds} />
      <SpendingPace />
    </section>
  );
}
