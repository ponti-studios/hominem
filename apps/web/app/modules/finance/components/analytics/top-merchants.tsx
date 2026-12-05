import { format } from 'date-fns';

import { RankedList } from '~/modules/finance/components/analytics/ranked-list';
import { useFinanceTopMerchants } from '~/modules/finance/hooks/use-finance-top-merchants';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { timesLabel } from '~/modules/finance/lib/ranges';

interface TopMerchantsProps {
  dateFrom?: Date | undefined;
  dateTo?: Date | undefined;
  selectedAccount?: string | undefined;
  selectedTag?: string | undefined;
  currency?: string | undefined;
}

export function TopMerchants({
  dateFrom,
  dateTo,
  selectedAccount,
  selectedTag,
  currency,
}: TopMerchantsProps) {
  const { data, isLoading, error } = useFinanceTopMerchants({
    // Formatted in local time: toISOString would slip a day east of Greenwich.
    from: dateFrom ? format(dateFrom, 'yyyy-MM-dd') : undefined,
    to: dateTo ? format(dateTo, 'yyyy-MM-dd') : undefined,
    account: selectedAccount !== 'all' ? selectedAccount : undefined,
    tag: selectedTag || undefined,
    currency,
    limit: 5,
  });
  const merchants = data?.merchants ?? [];
  const largest = Math.max(...merchants.map((merchant) => merchant.totalSpent), 0);

  return (
    <RankedList
      title="Top Merchants"
      loading={isLoading}
      error={error ? 'Merchants unavailable. Retry later.' : null}
      rows={merchants.map((merchant) => ({
        key: `${merchant.currencyCode}-${merchant.name}`,
        label: merchant.name,
        detail: timesLabel(merchant.transactionCount),
        value: formatCurrency(merchant.totalSpent, merchant.currencyCode),
        share: largest > 0 ? (merchant.totalSpent / largest) * 100 : 0,
      }))}
    />
  );
}
