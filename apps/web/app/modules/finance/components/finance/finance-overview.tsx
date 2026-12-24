import type { AccountListOutput } from '@hominem/rpc/finance';
import type { ReactNode } from 'react';

import { AccountsSummary } from './accounts-summary';
import { NetWorth } from './net-worth';
import { SpendingPace } from './spending-pace';

export function FinanceOverview({
  accounts,
  archivedAccountIds,
  children,
}: {
  accounts: AccountListOutput['accounts'];
  archivedAccountIds: string[];
  children?: ReactNode;
}) {
  return (
    <section
      aria-label="Monthly financial overview"
      className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12"
    >
      <div className="lg:col-span-5">
        <NetWorth accounts={accounts} />
      </div>
      <div className="lg:col-span-7">
        <SpendingPace />
      </div>
      <div className="lg:col-span-12 xl:col-span-4">
        <AccountsSummary accounts={accounts} archivedIds={archivedAccountIds} />
      </div>
      {children ? <div className="lg:col-span-12 xl:col-span-8">{children}</div> : null}
    </section>
  );
}
