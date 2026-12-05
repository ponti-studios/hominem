import { useState } from 'react';

import { CurrencyTabs } from '~/modules/finance/components/analytics/currency-tabs';
import { SpendingTrends } from '~/modules/finance/components/analytics/spending-trends';
import { useCurrencySeries } from '~/modules/finance/hooks/use-currency-series';
import { presetRange } from '~/modules/finance/lib/ranges';

/** Six months of one account, drawn the same way analytics draws the whole ledger. */
export function AccountSpendingChart({ accountId }: { accountId: string }) {
  const [dates] = useState(() => presetRange('6m', new Date()));
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const series = useCurrencySeries(
    {
      dateFrom: dates.from,
      dateTo: dates.to,
      account: accountId,
      groupBy: 'month',
      includeStats: true,
    },
    chosenCurrency,
  );

  return (
    <section aria-label="Last six months" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-foreground">Last six months</h2>
        <CurrencyTabs
          currencies={series.currencies}
          value={series.currency}
          onChange={setChosenCurrency}
        />
      </div>
      <SpendingTrends
        data={series.data}
        currency={series.currency}
        groupBy="month"
        loading={series.isLoading}
        error={series.error?.message ?? null}
      />
    </section>
  );
}
