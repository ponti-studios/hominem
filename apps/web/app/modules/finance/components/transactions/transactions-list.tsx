import { EmptyState } from '@ponti-studios/ui/feedback';
import { Skeleton } from '@ponti-studios/ui/feedback';
import { Receipt } from 'lucide-react';
import { Fragment } from 'react';

import { List } from '~/components/design';
import { DayHeading } from '~/modules/finance/components/transactions/day-heading';
import { FinanceTransaction } from '~/modules/finance/components/transactions/finance-transaction';
import type { useFinanceTransactions } from '~/modules/finance/hooks/use-finance-data';
import { formatDayHeading, groupByDay } from '~/modules/finance/lib/overview';

type TransactionFromAPI = ReturnType<typeof useFinanceTransactions>['transactions'][number];

// Every row animates in, but the stagger stops here (24ms a step): row 50 shouldn't
// wait over a second, so later rows arrive together with this one.
const ENTRANCE_STAGGER_ROWS = 12;

type TransactionsListProps = {
  loading: boolean;
  error: string | null;
  transactions: TransactionFromAPI[];
  /** Only true while the list is sorted by date; any other order scatters the days. */
  groupedByDay?: boolean;
  selectedIds: ReadonlySet<string>;
  onSelect: (transactionId: string) => void;
  onOpen: (transaction: TransactionFromAPI) => void;
  onPickCategory: (transaction: TransactionFromAPI) => void;
  /** The category a rule would give an uncategorized row. */
  suggestionFor: (transaction: TransactionFromAPI) => string | null;
};

export function TransactionsList({
  loading,
  error,
  transactions,
  groupedByDay = false,
  selectedIds,
  onSelect,
  onOpen,
  onPickCategory,
  suggestionFor,
}: TransactionsListProps) {
  if (loading) {
    return (
      <List.Items ariaLabel="Transactions">
        {Array.from({ length: 5 }, (_, i) => (
          <li
            key={`tx-skeleton-${i}`}
            className="flex h-12 items-center justify-between gap-4 px-4 sm:px-5"
          >
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-16" />
          </li>
        ))}
      </List.Items>
    );
  }

  if (error) {
    return (
      <EmptyState
        variant="dashed"
        title="Couldn’t load transactions"
        description={error}
        icon={<Receipt className="size-5" aria-hidden />}
      />
    );
  }

  if (transactions.length === 0) {
    return (
      <EmptyState
        variant="search"
        title="No transactions found"
        description="Try adjusting your filters or date range."
        icon={<Receipt className="size-5" aria-hidden />}
      />
    );
  }

  const row = (transaction: TransactionFromAPI) => (
    <FinanceTransaction
      entranceIndex={Math.min(transactions.indexOf(transaction), ENTRANCE_STAGGER_ROWS)}
      key={transaction.id}
      // With no day headings, the row has to say when it happened.
      note={groupedByDay ? undefined : formatDayHeading(transaction.postedOn.slice(0, 10))}
      onOpen={() => onOpen(transaction)}
      onPickCategory={() => onPickCategory(transaction)}
      onSelect={() => onSelect(transaction.id)}
      selected={selectedIds.has(transaction.id)}
      suggestion={suggestionFor(transaction)}
      transaction={transaction}
    />
  );

  return (
    <List.Items ariaLabel="Transactions">
      {groupedByDay
        ? groupByDay(transactions).map((group) => (
            <Fragment key={group.date}>
              <DayHeading date={group.date} />
              {group.rows.map(row)}
            </Fragment>
          ))
        : transactions.map(row)}
    </List.Items>
  );
}
