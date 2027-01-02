import type { TimeSeriesDataPoint } from '@hominem/rpc/finance';
import {
  bucketLabel,
  findLargestCompleteSpendingChange,
  isoDay,
  timesLabel,
  type GroupBy,
} from '@hominem/utils/finance';
import { List, ListHeader } from '@ponti-studios/ui/data-display';
import { SectionCard } from '@ponti-studios/ui/layout';

import { RowLink } from '~/components/design/lists';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

const TITLES = { month: 'Month by month', week: 'Week by week', day: 'Day by day' };

type MonthlyBreakdownProps = {
  data: TimeSeriesDataPoint[];
  currency: string;
  groupBy: GroupBy;
  dateFrom?: Date | undefined;
  dateTo?: Date | undefined;
  selectedTag?: string | undefined;
};

export function MonthlyBreakdown({
  data,
  currency,
  groupBy,
  dateFrom,
  dateTo,
  selectedTag,
}: MonthlyBreakdownProps) {
  if (data.length === 0) return null;
  const rows = [...data].sort((a, b) => b.date.localeCompare(a.date));
  const change = findLargestCompleteSpendingChange({
    data: rows,
    from: dateFrom && isoDay(dateFrom),
    to: dateTo && isoDay(dateTo),
    groupBy,
    today: isoDay(new Date()),
  });
  const money = (amount: number) => formatCurrency(Math.abs(amount), currency);

  return (
    <SectionCard>
      <ListHeader count={rows.length} title={TITLES[groupBy]} />
      {change && change.delta !== 0 ? (
        <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
          Biggest swing: spending{' '}
          <span className="font-medium text-foreground">
            {change.delta > 0 ? 'rose' : 'fell'} {money(change.delta)}
          </span>{' '}
          from {bucketLabel(change.previous.date, groupBy)} to{' '}
          {bucketLabel(change.current.date, groupBy)}.
        </p>
      ) : null}
      <List.Items ariaLabel={TITLES[groupBy]}>
        {rows.map((item) => {
          const row = {
            title: bucketLabel(item.date, groupBy),
            subtitle: `${timesLabel(item.count)} · ${money(item.income)} in`,
            trailing: (
              <span className="font-medium text-foreground">{money(item.expenses)} out</span>
            ),
          };
          return (
            <li key={item.date}>
              {/* Only months have a page of their own to open. */}
              {groupBy === 'month' ? (
                <RowLink
                  {...row}
                  to={`/finance/analytics/monthly/${item.date}${selectedTag ? `?tag=${encodeURIComponent(selectedTag)}` : ''}`}
                />
              ) : (
                <List.Row {...row} />
              )}
            </li>
          );
        })}
      </List.Items>
    </SectionCard>
  );
}
