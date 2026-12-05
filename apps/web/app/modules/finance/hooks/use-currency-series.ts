import { useTimeSeriesData } from '~/modules/finance/hooks/use-time-series';

type SeriesParams = Omit<Parameters<typeof useTimeSeriesData>[0], 'currency' | 'enabled'>;

/**
 * A time series in exactly one currency. The first read says which currencies the filters
 * cover; when there's more than one, a second read narrows to the chosen (or busiest) one.
 */
export function useCurrencySeries(params: SeriesParams, chosen: string | undefined) {
  const everything = useTimeSeriesData(params);
  const currencies = everything.data?.currencyCodes ?? [];
  const currency = chosen && currencies.includes(chosen) ? chosen : currencies[0];
  const mixed = currencies.length > 1;
  const narrowed = useTimeSeriesData({ ...params, currency, enabled: mixed });
  const active = mixed ? narrowed : everything;

  return {
    currencies,
    currency,
    data: active.data,
    isLoading: everything.isLoading || active.isLoading,
    error: everything.error ?? active.error,
    formatDateLabel: active.formatDateLabel,
  };
}
