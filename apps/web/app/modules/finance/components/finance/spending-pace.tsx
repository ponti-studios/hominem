import { format, startOfMonth, subDays, subMonths } from 'date-fns';
import { useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { PanelState, SectionCard } from '~/components/design';
import { useMonthlyStats } from '~/modules/finance/hooks/use-monthly-stats';
import { useTimeSeriesData } from '~/modules/finance/hooks/use-time-series';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { buildSpendingPace } from '~/modules/finance/lib/overview';

const axisTick = { fill: 'var(--text-secondary)', fontSize: 11 };

/** The headline: what's gone out this month, and whether that's more than usual. */
export function SpendingPace() {
  const [today] = useState(() => new Date());
  const [lastMonth] = useState(() => subMonths(today, 1));
  const month = useMonthlyStats(format(today, 'yyyy-MM'));
  const previousMonth = useMonthlyStats(format(lastMonth, 'yyyy-MM'));
  const series = useTimeSeriesData({
    dateFrom: startOfMonth(today),
    dateTo: today,
    groupBy: 'day',
    compareToPrevious: false,
  });
  const previousSeries = useTimeSeriesData({
    dateFrom: startOfMonth(lastMonth),
    dateTo: subDays(startOfMonth(today), 1),
    groupBy: 'day',
    compareToPrevious: false,
  });

  const loading =
    month.isLoading || previousMonth.isLoading || series.isLoading || previousSeries.isLoading;
  const failed = Boolean(
    month.error || previousMonth.error || series.error || previousSeries.error,
  );
  const rows = month.stats?.currencyBreakdown ?? [];
  // The daily series sums every currency, so it only means something when both months share one.
  const codes = new Set(
    [...rows, ...(previousMonth.stats?.currencyBreakdown ?? [])].map((row) => row.currencyCode),
  );
  const currency = codes.size === 1 ? [...codes][0] : undefined;
  const pace = buildSpendingPace(today, series.data?.data ?? [], previousSeries.data?.data ?? []);
  const difference = pace.spent - pace.previousSpent;
  const lastMonthName = format(lastMonth, 'MMMM');

  return (
    <SectionCard className="flex flex-col p-5 sm:p-7">
      <h2 className="text-[13px] font-medium text-muted-foreground">Spending pace</h2>
      {loading ? (
        <div
          className="mt-4 h-72 rounded-2xl bg-muted"
          role="status"
          aria-label="Loading spending"
        />
      ) : failed ? (
        <PanelState title="Spending unavailable" />
      ) : !currency ? (
        codes.size === 0 ? (
          <PanelState title="No spending recorded yet" />
        ) : (
          <ul aria-label="Spent this month by currency" className="mt-2 space-y-1">
            {rows.map((row) => (
              <li key={row.currencyCode} className="text-3xl font-semibold tabular-nums">
                {formatCurrency(row.expenses, row.currencyCode)}
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <p className="mt-1 text-4xl font-semibold tracking-tight text-foreground tabular-nums sm:text-5xl">
            {formatCurrency(pace.spent, currency)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            spent in {format(today, 'MMMM')}
            {pace.previousSpent > 0 || pace.spent > 0 ? (
              <>
                {' · '}
                <span className={difference > 0 ? 'text-destructive-text' : 'text-success-text'}>
                  {difference === 0
                    ? 'level with'
                    : `${formatCurrency(Math.abs(difference), currency)} ${difference > 0 ? 'more than' : 'less than'}`}
                </span>{' '}
                this point in {lastMonthName}
              </>
            ) : null}
          </p>
          <div
            className="mt-4 h-56 sm:h-64"
            role="img"
            aria-label={`Running spend: ${format(today, 'MMMM')} against ${lastMonthName}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={pace.points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--border-default)"
                  strokeDasharray="3 5"
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                  tick={axisTick}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickCount={4}
                  width={56}
                  tick={axisTick}
                  tickFormatter={(value: number) => formatCurrency(value, currency)}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), currency)}
                  labelFormatter={(day) => `Day ${day}`}
                  contentStyle={{
                    backgroundColor: 'var(--popover)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    borderRadius: '12px',
                  }}
                  labelStyle={{ color: 'var(--text-secondary)' }}
                />
                <Line
                  type="monotone"
                  dataKey="previous"
                  name={lastMonthName}
                  stroke="var(--text-secondary)"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="current"
                  name={format(today, 'MMMM')}
                  stroke="var(--primary)"
                  strokeWidth={2.5}
                  fill="var(--primary)"
                  fillOpacity={0.1}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex gap-4 text-xs text-muted-foreground" aria-hidden>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-primary" />
              {format(today, 'MMMM')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t border-dashed border-muted-foreground" />
              {lastMonthName}
            </span>
          </div>
        </>
      )}
    </SectionCard>
  );
}
