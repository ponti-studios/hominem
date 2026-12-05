import { RankedList } from '~/modules/finance/components/analytics/ranked-list';
import { useTagBreakdown } from '~/modules/finance/hooks/use-analytics';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { timesLabel } from '~/modules/finance/lib/ranges';

interface TopTagsProps {
  dateFrom?: Date | undefined;
  dateTo?: Date | undefined;
  selectedAccount?: string | undefined;
  currency?: string | undefined;
}

export function TopTags({ dateFrom, dateTo, selectedAccount, currency }: TopTagsProps) {
  const { data, isLoading, error } = useTagBreakdown({
    from: dateFrom,
    to: dateTo,
    account: selectedAccount,
    limit: 50,
  });
  const tags = (data?.breakdown ?? [])
    .filter((item) => item.tag !== '(untagged)')
    .filter((item) => !currency || item.currencyCode === currency)
    .slice(0, 5);
  const largest = Math.max(...tags.map((item) => item.amount), 0);

  return (
    <RankedList
      title="Top Tags"
      loading={isLoading}
      error={error ? 'Tags unavailable. Retry later.' : null}
      rows={tags.map((item) => ({
        key: `${item.currencyCode}-${item.tag}`,
        label: item.tag,
        detail: timesLabel(item.transactionCount),
        value: formatCurrency(item.amount, item.currencyCode),
        share: largest > 0 ? (item.amount / largest) * 100 : 0,
      }))}
    />
  );
}
