import { bucketLabel, timesLabel } from '@hominem/utils/finance';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { AppScreen, GroupRow, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import { useFinanceRefresh, useMonthlyStats } from '~/services/finance/use-finance-insights';

import { formatFinanceMoney } from '../finance-format';
import { CurrencyChip, Figure, MeterRow, Money } from './parts';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Did this month leave me better off? */
export function MonthScreen() {
  const params = useLocalSearchParams<{ month?: string }>();
  const month = params.month && MONTH.test(params.month) ? params.month : undefined;
  const { data, isError, refetch } = useMonthlyStats(month);
  const refresh = useFinanceRefresh();
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const title = <Stack.Screen options={{ title: month ? bucketLabel(month, 'month') : 'Month' }} />;

  if (!month) {
    return (
      <AppScreen>
        {title}
        <EmptyState icon="calendar" title="No such month" />
      </AppScreen>
    );
  }
  if (!data) {
    return (
      <AppScreen>
        {title}
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Month unavailable"
        />
      </AppScreen>
    );
  }

  const busiestFirst = [...data.currencyBreakdown].sort(
    (a, b) => b.transactionCount - a.transactionCount,
  );
  const stats =
    busiestFirst.find(({ currencyCode }) => currencyCode === chosenCurrency) ?? busiestFirst[0];
  if (!stats) {
    return (
      <AppScreen {...refresh} testID="finance-month-screen">
        {title}
        <EmptyState icon="calendar" title="Nothing this month" />
      </AppScreen>
    );
  }

  const currency = stats.currencyCode;
  const tags = stats.tagSpending
    .map(({ amount, name }) => ({ amount: Math.abs(amount), name }))
    .sort((a, b) => b.amount - a.amount);
  const spent = Math.abs(stats.expenses);
  return (
    <AppScreen {...refresh} testID="finance-month-screen">
      {title}
      <Figure
        label="Net"
        sub={timesLabel(stats.transactionCount)}
        testID="finance-month-net"
        tone={stats.net < 0 ? 'destructiveText' : 'foreground'}
        value={formatFinanceMoney(stats.net, currency)}
      />
      <CurrencyChip
        currencies={busiestFirst.map(({ currencyCode }) => currencyCode)}
        onChange={setChosenCurrency}
        value={currency}
      />
      <RowGroup>
        <GroupRow
          title="Income"
          trailing=<Money amount={stats.income} currency={currency} signed />
        />
        <GroupRow title="Spent" trailing=<Money amount={spent} currency={currency} /> />
        {stats.topMerchant && spent > 0 ? (
          <GroupRow
            title="Top merchant"
            trailing={
              <AppText flexShrink={1} numberOfLines={1} tone="mutedForeground">
                {stats.topMerchant}
              </AppText>
            }
          />
        ) : null}
      </RowGroup>
      <RowGroup testID="finance-month-tags" title="Tags">
        {tags.map(({ amount, name }) => (
          <MeterRow
            detail={`${spent > 0 ? Math.round((amount / spent) * 100) : 0}%`}
            fraction={spent > 0 ? amount / spent : 0}
            key={name}
            testID={`finance-month-tag-${name}`}
            title={name}
            value={formatFinanceMoney(amount, currency)}
          />
        ))}
      </RowGroup>
    </AppScreen>
  );
}
