import type { SpendingTimeSeriesOutput } from '@hominem/rpc/finance';
import { Stat } from '@ponti-studios/ui/data-display';
import { PanelState } from '@ponti-studios/ui/feedback';
import { SectionCard } from '@ponti-studios/ui/layout';
import { FilterTabs } from '@ponti-studios/ui/primitives';
import { Suspense, useState } from 'react';

import {
  LazyArea,
  LazyBar,
  LazyCartesianGrid,
  LazyComposedChart,
  LazyResponsiveContainer,
  LazyTooltip,
  LazyXAxis,
  LazyYAxis,
} from '~/modules/finance/components/lazy-recharts';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { bucketLabel, type GroupBy } from '~/modules/finance/lib/ranges';

const CHART_TYPES = [
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bar' },
] as const;

const axisTick = { fill: 'var(--text-secondary)', fontSize: 11 };

const SERIES = [
  { key: 'Income', color: 'var(--success)' },
  { key: 'Spent', color: 'var(--primary)' },
] as const;

type SpendingTrendsProps = {
  data: SpendingTimeSeriesOutput | undefined;
  currency: string | undefined;
  groupBy: GroupBy;
  loading: boolean;
  error: string | null;
};

/** The headline figures for the range, over the chart that explains them. */
export function SpendingTrends({ data, currency, groupBy, loading, error }: SpendingTrendsProps) {
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');
  const stats = data?.stats;

  if (loading) {
    return (
      <SectionCard className="p-5 sm:p-7">
        <div className="h-96 rounded-2xl bg-muted" role="status" aria-label="Loading analytics" />
      </SectionCard>
    );
  }
  if (error || !currency || !stats || !data?.data.length) {
    return (
      <SectionCard>
        <PanelState
          title={error ? 'Analytics unavailable' : 'Nothing in this range'}
          description={error ?? 'Try a longer range or fewer filters.'}
        />
      </SectionCard>
    );
  }

  const money = (amount: number) => formatCurrency(amount, currency);
  const { totalIncome = 0, totalExpenses = 0, averageExpenses = 0 } = stats;
  const net = totalIncome - totalExpenses;
  const points = data.data.map((point) => ({
    name: bucketLabel(point.date, groupBy),
    Income: point.income,
    Spent: Math.abs(point.expenses),
  }));

  return (
    <SectionCard className="p-5 sm:p-7">
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        <Stat label="Income" value={money(totalIncome)} />
        <Stat label="Spent" value={money(totalExpenses)} />
        <Stat label="Net" value={money(net)} tone={net < 0 ? 'danger' : 'default'} />
        <Stat label={`Spent per ${groupBy}`} value={money(averageExpenses)} />
      </div>
      <div className="mt-6 flex items-center justify-between gap-4 border-t border-border pt-4">
        <div className="flex gap-4 text-xs text-muted-foreground" aria-hidden>
          {SERIES.map((series) => (
            <span key={series.key} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: series.color }} />
              {series.key}
            </span>
          ))}
        </div>
        <FilterTabs
          ariaLabel="Chart type"
          options={CHART_TYPES}
          value={chartType}
          onChange={setChartType}
        />
      </div>
      <div
        className="mt-3 h-64 sm:h-72"
        role="img"
        aria-label={`Income and spending per ${groupBy}`}
      >
        <Suspense fallback={<div className="size-full" />}>
          <LazyResponsiveContainer width="100%" height="100%">
            <LazyComposedChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <LazyCartesianGrid
                vertical={false}
                stroke="var(--border-default)"
                strokeDasharray="3 5"
              />
              <LazyXAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                minTickGap={24}
                tick={axisTick}
              />
              <LazyYAxis
                axisLine={false}
                tickLine={false}
                tickCount={4}
                width={64}
                tick={axisTick}
                tickFormatter={(value: number) => money(value)}
              />
              <LazyTooltip
                formatter={(value) => money(Number(value))}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                  borderRadius: '12px',
                }}
                labelStyle={{ color: 'var(--text-secondary)' }}
              />
              {SERIES.map((series) =>
                chartType === 'area' ? (
                  <LazyArea
                    key={series.key}
                    type="monotone"
                    dataKey={series.key}
                    stroke={series.color}
                    strokeWidth={2}
                    fill={series.color}
                    fillOpacity={0.1}
                    isAnimationActive={false}
                  />
                ) : (
                  <LazyBar
                    key={series.key}
                    dataKey={series.key}
                    fill={series.color}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                ),
              )}
            </LazyComposedChart>
          </LazyResponsiveContainer>
        </Suspense>
      </div>
    </SectionCard>
  );
}
