import { format } from 'date-fns';
import { useState } from 'react';

import { Meter, PanelState, SectionCard } from '~/components/design';
import { DataTable } from '~/components/design/data-table';
import { useBudgets } from '~/modules/finance/hooks/use-budgets';
import {
  type MonthlyStatsContract,
  useMonthlyStats,
} from '~/modules/finance/hooks/use-monthly-stats';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

const cadenceLabels = new Map<string, string>([
  ['weekly', 'this week'],
  ['monthly', 'this month'],
  ['quarterly', 'this quarter'],
]);

function BudgetMeters() {
  const { data, error } = useBudgets();
  if (error) {
    return <p className="mt-6 text-[13px] text-muted-foreground">Budgets are unavailable.</p>;
  }
  const currency = data?.primaryCurrency;
  if (!currency) return null;
  // Tag budgets sit inside their category's budget, so only categories get a bar.
  const budgets = data.budgets.flatMap((budget) =>
    'spentCents' in budget && !budget.tagId ? [budget] : [],
  );
  if (budgets.length === 0) return null;

  return (
    <div className="mt-6">
      <h3 className="text-[13px] font-medium text-muted-foreground">Budgets</h3>
      <ul className="mt-3 space-y-4">
        {budgets.map((budget) => {
          const over = budget.remainingCents < 0;
          const period = cadenceLabels.get(budget.cadence) ?? budget.cadence;
          return (
            <li key={budget.id}>
              <Meter
                label={budget.categoryName}
                valueLabel={`${formatCurrency(Math.abs(budget.remainingCents) / 100, currency)} ${over ? 'over' : 'left'}`}
                percent={
                  budget.availableCents > 0
                    ? (budget.spentCents / budget.availableCents) * 100
                    : budget.spentCents > 0
                      ? 100
                      : 0
                }
                description={`${formatCurrency(budget.spentCents / 100, currency)} spent ${period}`}
              />
              {budget.uncountedForeignTransactionCount > 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Leaves out {budget.uncountedForeignTransactionCount} in other currencies
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Row = MonthlyStatsContract['currencyBreakdown'][number];

export function MonthSummary() {
  const [today] = useState(() => new Date());
  const { stats, isLoading, error } = useMonthlyStats(format(today, 'yyyy-MM'));
  // Busiest currency first, the same one the spending chart opens on.
  const rows = [...(stats?.currencyBreakdown ?? [])].sort(
    (left, right) => right.transactionCount - left.transactionCount,
  );

  return (
    <SectionCard index={1} className="p-5 sm:p-7">
      <h2 className="text-[13px] font-medium text-muted-foreground">
        {format(today, 'MMMM')} so far
      </h2>
      {isLoading ? (
        <div className="mt-4 h-28 rounded-2xl bg-muted" role="status" aria-label="Loading totals" />
      ) : error ? (
        <PanelState title="Monthly totals unavailable" />
      ) : rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No activity this month.</p>
      ) : (
        <div className="mt-3">
          <DataTable
            ariaLabel="Income, spending and net this month"
            keyOf={(row) => row.currencyCode}
            rows={rows}
            columns={[
              // The code column only earns its room when there's more than one currency.
              ...(rows.length > 1
                ? [
                    {
                      key: 'currency',
                      header: 'Currency',
                      render: (row: Row) => (
                        <span className="text-xs text-muted-foreground">{row.currencyCode}</span>
                      ),
                    },
                  ]
                : []),
              {
                key: 'income',
                header: 'Income',
                align: 'right' as const,
                render: (row: Row) => formatCurrency(row.income, row.currencyCode),
              },
              {
                key: 'spent',
                header: 'Spent',
                align: 'right' as const,
                render: (row: Row) => formatCurrency(row.expenses, row.currencyCode),
              },
              {
                key: 'net',
                header: 'Net',
                align: 'right' as const,
                render: (row: Row) => (
                  <span className={row.net < 0 ? 'text-destructive-text' : 'text-success-text'}>
                    {formatCurrency(row.net, row.currencyCode)}
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}
      <BudgetMeters />
    </SectionCard>
  );
}
