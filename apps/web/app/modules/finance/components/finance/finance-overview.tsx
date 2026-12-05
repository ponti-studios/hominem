import type { AccountListOutput } from '@hominem/rpc/finance';

import { AccountsSummary } from './accounts-summary';
import { MonthSummary } from './month-summary';
import { SpendingPace } from './spending-pace';

export function FinanceOverview({ accounts }: { accounts: AccountListOutput['accounts'] }) {
  return (
    <section aria-label="Monthly financial overview" className="space-y-5">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)]">
        <SpendingPace />
        <MonthSummary />
      </div>
      <AccountsSummary accounts={accounts} />
    </section>
  );
}
