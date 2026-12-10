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
import { CurrencyTabs } from '~/modules/finance/components/analytics/currency-tabs';
import { useMonthlyStats } from '~/modules/finance/hooks/use-monthly-stats';
import { useTimeSeriesData } from '~/modules/finance/hooks/use-time-series';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { buildSpendingPace } from '~/modules/finance/lib/overview';

import { BudgetMeters } from './budget-meters';

const axisTick = { fill: 'var(--text-secondary)', fontSize: 11 };

/** The month in one currency: what's gone out, how that compares, and what came in. */
export function SpendingPace() {
  const [today] = useState(() => new Date());
  const [lastMonth] = useState(() => subMonths(today, 1));
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const month = useMonthlyStats(format(today, 'yyyy-MM'));
  const previousMonth = useMonthlyStats(format(lastMonth, 'yyyy-MM'));
  // Currencies don't add up, so the chart shows one: the one picked, or the busiest.
  const activity = new Map<string, number>();
  for (const row of [
    ...(month.stats?.currencyBreakdown ?? []),
    ...(previousMonth.stats?.currencyBreakdown ?? []),
  ]) {
    activity.set(row.currencyCode, (activity.get(row.currencyCode) ?? 0) + row.transactionCount);
  }
  const currencies = [...activity.keys()].sort(
    (left, right) => (activity.get(right) ?? 0) - (activity.get(left) ?? 0),
  );
  const currency = chosenCurrency && activity.has(chosenCurrency) ? chosenCurrency : currencies[0];
  const series = useTimeSeriesData({
    dateFrom: startOfMonth(today),
    dateTo: today,
    groupBy: 'day',
    compareToPrevious: false,
    currency,
    enabled: Boolean(currency),
  });
  const previousSeries = useTimeSeriesData({
    dateFrom: startOfMonth(lastMonth),
    dateTo: subDays(startOfMonth(today), 1),
    groupBy: 'day',
    compareToPrevious: false,
    currency,
    enabled: Boolean(currency),
  });

  const loading =
    month.isLoading || previousMonth.isLoading || series.isLoading || previousSeries.isLoading;
  const failed = Boolean(
    month.error || previousMonth.error || series.error || previousSeries.error,
  );
  const pace = buildSpendingPace(today, series.data?.data ?? [], previousSeries.data?.data ?? []);
  const totals = month.stats?.currencyBreakdown.find((row) => row.currencyCode === currency);
  const lastMonthName = format(lastMonth, 'MMMM');

  return (
    <SectionCard className="flex flex-col p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted-foreground">{format(today, 'MMMM')}</h2>
        <CurrencyTabs currencies={currencies} value={currency} onChange={setChosenCurrency} />
      </div>
      {loading ? (
        <div
          className="mt-4 h-72 rounded-2xl bg-muted"
          role="status"
          aria-label="Loading spending"
        />
      ) : failed ? (
        <PanelState title="Spending unavailable" />
      ) : !currency ? (
        <PanelState title="No spending recorded yet" />
      ) : (
        <>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <div>
              <p className="mt-1 text-4xl font-semibold tracking-tight text-foreground tabular-nums sm:text-5xl">
                {formatCurrency(pace.spent, currency)}
              </p>
            </div>
            {totals ? (
              <dl className="flex gap-8 pb-1 text-sm">
                <div>
                  <dt className="text-[13px] text-muted-foreground">Income</dt>
                  <dd className="mt-0.5 text-xl font-medium tabular-nums text-foreground">
                    {formatCurrency(totals.income, currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted-foreground">Net</dt>
                  <dd
                    className={`mt-0.5 text-xl font-medium tabular-nums ${totals.net < 0 ? 'text-destructive-text' : 'text-success-text'}`}
                  >
                    {formatCurrency(totals.net, currency)}
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>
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
          <BudgetMeters />
        </>
      )}
    </SectionCard>
  );
}
