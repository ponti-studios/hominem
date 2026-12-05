import { useState } from 'react';
import { useParams } from 'react-router';

import { PageHeader } from '~/components/design';
import { BackLink } from '~/components/design/detail';
import { AccountSelect } from '~/modules/finance/components/account-select';
import { CurrencyTabs } from '~/modules/finance/components/analytics/currency-tabs';
import { MonthlyBreakdown } from '~/modules/finance/components/analytics/monthly-breakdown';
import { SpendingTrends } from '~/modules/finance/components/analytics/spending-trends';
import { useCurrencySeries } from '~/modules/finance/hooks/use-currency-series';
import { presetRange } from '~/modules/finance/lib/ranges';

export default function TagAnalyticsPage() {
  const { tag } = useParams<{ tag: string }>();
  const [selectedAccount, setSelectedAccount] = useState('all');
  const [dates] = useState(() => presetRange('6m', new Date()));
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const series = useCurrencySeries(
    {
      dateFrom: dates.from,
      dateTo: dates.to,
      account: selectedAccount === 'all' ? undefined : selectedAccount,
      tag,
      groupBy: 'month',
      includeStats: true,
    },
    chosenCurrency,
  );

  return (
    <div className="space-y-5">
      <PageHeader
        back={<BackLink to="/finance/analytics" label="Analytics" />}
        eyebrow="Analytics"
        title={`Tag analysis: ${tag}`}
        actions={
          <>
            <CurrencyTabs
              currencies={series.currencies}
              value={series.currency}
              onChange={setChosenCurrency}
            />
            <AccountSelect
              selectedAccount={selectedAccount}
              setSelectedAccount={setSelectedAccount}
            />
          </>
        }
      />
      <SpendingTrends
        data={series.data}
        currency={series.currency}
        groupBy="month"
        loading={series.isLoading}
        error={series.error?.message ?? null}
      />
      {series.currency && !series.isLoading ? (
        <MonthlyBreakdown
          data={series.data?.data ?? []}
          currency={series.currency}
          groupBy="month"
          dateFrom={dates.from}
          dateTo={dates.to}
          selectedTag={tag}
        />
      ) : null}
    </div>
  );
}
