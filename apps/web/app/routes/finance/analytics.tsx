import { getLastMonthFromRange } from '@hominem/utils/dates';
import { PageHeader } from '@ponti-studios/ui/layout';
import { useState } from 'react';

import {
  AnalyticsControls,
  type RangeValue,
} from '~/modules/finance/components/analytics/analytics-controls';
import { CurrencyTabs } from '~/modules/finance/components/analytics/currency-tabs';
import { MonthlyBreakdown } from '~/modules/finance/components/analytics/monthly-breakdown';
import { SpendingTrends } from '~/modules/finance/components/analytics/spending-trends';
import { TopMerchants } from '~/modules/finance/components/analytics/top-merchants';
import { TopTags } from '~/modules/finance/components/analytics/top-tags';
import { BudgetOverview } from '~/modules/finance/components/budget-overview';
import { RunwayCard } from '~/modules/finance/components/runway/runway-card';
import { useCurrencySeries } from '~/modules/finance/hooks/use-currency-series';
import {
  defaultGroupBy,
  type GroupBy,
  presetRange,
  type RangePreset,
} from '~/modules/finance/lib/ranges';
import { loadRunway, saveRunwaySettings } from '~/modules/finance/lib/runway.server';

import type { Route } from './+types/analytics';

export function loader({ request }: Route.LoaderArgs) {
  return loadRunway(request);
}

export function action({ request }: Route.ActionArgs) {
  return saveRunwaySettings(request);
}

export default function FinanceAnalyticsPage({ loaderData }: Route.ComponentProps) {
  const { live, settings } = loaderData;
  const [range, setRange] = useState<RangeValue>('1m');
  const [dates, setDates] = useState(() => presetRange('1m', new Date()));
  const [account, setAccount] = useState('all');
  const [tag, setTag] = useState('');
  // Custom keeps the grouping of the preset it started from.
  const [preset, setPreset] = useState<RangePreset>('1m');
  const [chosenGroupBy, setGroupBy] = useState<GroupBy>();
  const groupBy = chosenGroupBy ?? defaultGroupBy(preset);
  const [chosenCurrency, setChosenCurrency] = useState<string>();

  const series = useCurrencySeries(
    {
      dateFrom: dates.from,
      dateTo: dates.to,
      account: account === 'all' ? undefined : account,
      tag: tag || undefined,
      groupBy,
      includeStats: true,
    },
    chosenCurrency,
  );
  const filters = { dateFrom: dates.from, dateTo: dates.to, selectedAccount: account };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics"
        actions={
          <>
            <CurrencyTabs
              currencies={series.currencies}
              value={series.currency}
              onChange={setChosenCurrency}
            />
          </>
        }
      />
      <AnalyticsControls
        range={range}
        onRangeChange={(next) => {
          setRange(next);
          // Custom keeps whatever is on screen as its starting point.
          if (next === 'custom') return;
          setPreset(next);
          setDates(presetRange(next, new Date()));
        }}
        dateFrom={dates.from}
        dateTo={dates.to}
        onDatesChange={(from, to) => setDates({ from, to })}
        account={account}
        onAccountChange={setAccount}
        tag={tag}
        onTagChange={setTag}
        groupBy={groupBy}
        defaultGroupBy={defaultGroupBy(preset)}
        onGroupByChange={setGroupBy}
      />
      <SpendingTrends
        data={series.data}
        currency={series.currency}
        groupBy={groupBy}
        loading={series.isLoading}
        error={series.error?.message ?? null}
      />
      <BudgetOverview selectedMonthYear={getLastMonthFromRange(dates.from, dates.to)} />
      {series.currency ? (
        <div className="grid items-start gap-4 empty:hidden lg:grid-cols-2 lg:[&>:only-child]:col-span-2">
          <TopTags {...filters} currency={series.currency} />
          <TopMerchants {...filters} selectedTag={tag} currency={series.currency} />
        </div>
      ) : null}
      {series.currency && !series.isLoading ? (
        <MonthlyBreakdown
          data={series.data?.data ?? []}
          currency={series.currency}
          groupBy={groupBy}
          dateFrom={dates.from}
          dateTo={dates.to}
          selectedTag={tag}
        />
      ) : null}
      {live && settings ? <RunwayCard live={live} settings={settings} /> : null}
    </div>
  );
}
