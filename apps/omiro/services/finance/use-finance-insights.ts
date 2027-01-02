import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { GroupBy } from '@hominem/utils/finance';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  accountListSchema,
  affordabilityContextSchema,
  budgetListSchema,
  financeTagsSchema,
  monthlyStatsSchema,
  runwayForecastSchema,
  spendingSeriesSchema,
  tagBreakdownSchema,
  topMerchantsSchema,
  transactionListSchema,
} from './insights-schema';

const RECENT_LIMIT = 5;
const TOP_LIMIT = 5;
// The API returns only the newest 50 buckets unless asked, which would cut a long daily range.
const SERIES_LIMIT = 4000;

/** Pull to refresh: every finance figure on screen comes back together. */
export function useFinanceRefresh() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void queryClient
      .invalidateQueries({ queryKey: queryKeys.finance.all })
      .finally(() => setRefreshing(false));
  };
  return { onRefresh, refreshing };
}

export function useFinanceAccountList() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.accounts.list,
    queryFn: async () => {
      const response = await client.api.finance.accounts.list.$get({ query: {} });
      return accountListSchema.parse(await response.json());
    },
  });
}

export function useRecentTransactions() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.transactions.list({ filters: {}, limit: RECENT_LIMIT }),
    queryFn: async () => {
      const response = await client.api.finance.transactions.list.$get({
        query: { limit: String(RECENT_LIMIT) },
      });
      return transactionListSchema.parse(await response.json());
    },
  });
}

/** Days are YYYY-MM-DD. */
export interface SpendingFilters {
  account?: string | undefined;
  from: string;
  tag?: string | undefined;
  to: string;
}

interface SeriesOptions extends SpendingFilters {
  currency?: string | undefined;
  enabled?: boolean;
  groupBy: GroupBy;
}

function useSeries({ account, currency, enabled = true, from, groupBy, tag, to }: SeriesOptions) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.analyze.spendingTimeSeries({
      dateFrom: from,
      dateTo: to,
      account,
      tag,
      groupBy,
      currency,
      includeStats: false,
      compareToPrevious: false,
    }),
    enabled,
    queryFn: async () => {
      const response = await client.api.finance.analyze['spending-time-series'].$get({
        query: { from, to, account, tag, groupBy, currency, limit: String(SERIES_LIMIT) },
      });
      return spendingSeriesSchema.parse(await response.json());
    },
  });
}

/**
 * Spending in exactly one currency, because amounts in different currencies never add up. The
 * first read says which currencies there are, busiest first; a second narrows to one when needed.
 */
export function useSpendingSeries(
  options: Omit<SeriesOptions, 'currency' | 'enabled'>,
  chosen: string | undefined,
) {
  const everything = useSeries(options);
  const currencies = everything.data?.currencyCodes ?? [];
  const currency = chosen && currencies.includes(chosen) ? chosen : currencies[0];
  const mixed = currencies.length > 1;
  const narrowed = useSeries({ ...options, currency, enabled: mixed });
  const active = mixed ? narrowed : everything;
  return {
    currencies,
    currency,
    data: active.data?.data,
    isError: active.isError && !active.data,
    refetch: active.refetch,
  };
}

export function useTopTags(
  { account, from, to }: SpendingFilters,
  currency: string | undefined,
  enabled: boolean,
) {
  const client = useApiClient();
  // One more than shown: untagged spending comes back as a row of its own.
  const limit = TOP_LIMIT + 1;
  return useQuery({
    queryKey: queryKeys.finance.analyze.tagBreakdown({ from, to, account, limit, currency }),
    enabled: enabled && Boolean(currency),
    queryFn: async () => {
      const response = await client.api.finance.analyze['tag-breakdown'].$get({
        query: { from, to, account, currency, limit: String(limit) },
      });
      return tagBreakdownSchema.parse(await response.json());
    },
    select: ({ breakdown }) =>
      breakdown.filter(({ tag }) => tag !== '(untagged)').slice(0, TOP_LIMIT),
  });
}

export function useTopMerchants(
  { account, from, tag, to }: SpendingFilters,
  currency: string | undefined,
) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.analyze.topMerchants({
      from,
      to,
      account,
      tag,
      limit: TOP_LIMIT,
      currency,
    }),
    enabled: Boolean(currency),
    queryFn: async () => {
      const response = await client.api.finance.analyze['top-merchants'].$get({
        query: { from, to, account, tag, currency, limit: String(TOP_LIMIT) },
      });
      return topMerchantsSchema.parse(await response.json());
    },
    select: ({ merchants }) => merchants,
  });
}

/** `month` is YYYY-MM. */
export function useMonthlyStats(month: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.analyze.monthlyStats(month),
    enabled: Boolean(month),
    queryFn: async () => {
      const response = await client.api.finance.analyze['monthly-stats'].$get({ query: { month } });
      return monthlyStatsSchema.parse(await response.json());
    },
  });
}

export function useFinanceTags() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.tags.list,
    queryFn: async () =>
      financeTagsSchema.parse(await (await client.api.finance.tags.list.$get()).json()),
  });
}

export function useBudgets() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.budget.list,
    queryFn: async () =>
      budgetListSchema.parse(await (await client.api.finance.budget.list.$get()).json()),
  });
}

/** The runway with the settings behind it: the currency and the monthly caps. */
export function useRunwayForecast() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.runway.forecast,
    queryFn: async () =>
      runwayForecastSchema.parse(await (await client.api.finance.ledger.runway.$get()).json()),
  });
}

export function useAffordabilityContext() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.finance.affordability.context,
    queryFn: async () =>
      affordabilityContextSchema.parse(
        await (await client.api.finance.affordability.context.$get()).json(),
      ),
  });
}

/** The currency and the caps feed both the runway and the planner. */
function useInvalidateForecasts() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.finance.runway.forecast }),
      queryClient.invalidateQueries({ queryKey: queryKeys.finance.affordability.context }),
    ]);
}

export function useSaveForecastCurrency() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (currencyCode: string) => {
      await client.api.finance.runway.settings.currency.$post({ json: { currencyCode } });
    },
    onSuccess: useInvalidateForecasts(),
  });
}

export interface MonthlyCapInput {
  amount: number;
  categoryId: string;
  currencyCode: string;
}

export function useSaveMonthlyCap() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (json: MonthlyCapInput) => {
      await client.api.finance.runway.settings.budget.$post({ json });
    },
    onSuccess: useInvalidateForecasts(),
  });
}

export function useRemoveMonthlyCap() {
  const client = useApiClient();
  return useMutation({
    mutationFn: async (budgetId: string) => {
      await client.api.finance.runway.settings.budget.delete.$post({ json: { budgetId } });
    },
    onSuccess: useInvalidateForecasts(),
  });
}
