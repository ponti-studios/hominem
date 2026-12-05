import type { SpendingTimeSeriesOutput } from '@hominem/rpc/finance';
import { format } from 'date-fns';

import { useFinanceQuery } from '~/modules/finance/lib/api';

interface TimeSeriesParams {
  dateFrom?: Date | undefined;
  dateTo?: Date | undefined;
  account?: string | undefined;
  tag?: string | undefined;
  includeStats?: boolean | undefined;
  compareToPrevious?: boolean | undefined;
  groupBy?: 'month' | 'week' | 'day' | undefined;
  currency?: string | undefined;
  enabled?: boolean | undefined;
}

export function useTimeSeriesData({
  dateFrom,
  dateTo,
  account,
  tag,
  includeStats = true,
  compareToPrevious = true,
  groupBy = 'month',
  currency,
  enabled = true,
}: TimeSeriesParams) {
  const query = useFinanceQuery<SpendingTimeSeriesOutput>(
    [
      'finance',
      'analyze',
      'spending-time-series',
      {
        dateFrom: dateFrom?.toISOString(),
        dateTo: dateTo?.toISOString(),
        account,
        tag,
        includeStats,
        compareToPrevious,
        groupBy,
        currency,
      },
    ],
    ({ finance }) =>
      finance.analyze['spending-time-series']
        .$get({
          query: {
            ...(dateFrom ? { from: format(dateFrom, 'yyyy-MM-dd') } : {}),
            ...(dateTo ? { to: format(dateTo, 'yyyy-MM-dd') } : {}),
            ...(account && account !== 'all' ? { account } : {}),
            ...(tag ? { tag } : {}),
            ...(currency ? { currency } : {}),
            includeStats: String(includeStats),
            compareToPrevious: String(compareToPrevious),
            groupBy,
          },
        })
        .then((r) => r.json()),
    {
      enabled,
      staleTime: 5 * 60 * 1000,
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // exponential backoff
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  );

  const formatDateLabel = (dateStr: string) => {
    if (groupBy === 'month') {
      // YYYY-MM -> MMM YYYY
      const parts = dateStr.split('-');
      const year = parts[0];
      const month = parts[1];
      if (!year || !month) return dateStr;
      return new Date(
        Number.parseInt(year, 10),
        Number.parseInt(month, 10) - 1,
        1,
      ).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      });
    }
    return dateStr;
  };

  const chartData = Array.isArray(query.data?.data)
    ? query.data.data.map((item) => ({
        name: formatDateLabel(item.date),
        Spending: Math.abs(item.expenses || 0),
        Income: Math.abs(item.income || 0),
        Count: item.count,
        Average: Math.abs(item.average || 0),
        ...(item.trend ? { TrendChange: Number.parseFloat(item.trend.raw) } : {}),
      }))
    : [];

  return {
    ...query,
    chartData,
    formatDateLabel,
  };
}
