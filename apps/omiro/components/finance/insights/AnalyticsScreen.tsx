import {
  bucketLabel,
  defaultGroupBy,
  findLargestCompleteSpendingChange,
  type GroupBy,
  isoDay,
  presetRange,
  type RangePreset,
  timesLabel,
} from '@hominem/utils/finance';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Chip } from '~/components/ui/chip';
import { Column, Row } from '~/components/ui/layout';
import { AppScreen, GroupRow, HeaderAction, RowGroup, Segmented } from '~/components/ui/screen-kit';
import type { SeriesPoint } from '~/services/finance/insights-schema';
import {
  type SpendingFilters,
  useFinanceAccountList,
  useFinanceRefresh,
  useFinanceTags,
  useSpendingSeries,
  useTopMerchants,
  useTopTags,
} from '~/services/finance/use-finance-insights';
import { getFinanceMonthRoute } from '~/services/navigation/routes';

import { formatFinanceMoney } from '../finance-format';
import { AnalyticsFilterSheet } from './AnalyticsFilterSheet';
import { CurrencyChip, Figure, MeterRow, Money, RetryRow } from './parts';
import { fillBuckets, totals } from './series';
import { CHART_HEIGHT, TrendChart } from './TrendChart';

// Beyond this a bar is too thin to read, so the same amounts are drawn as a line.
const MAX_BARS = 31;
const ROWS_AT_FIRST = 6;
const ROWS_PER_PAGE = 24;

const RANGES = [
  { key: '1m', label: '1M', testID: 'finance-range-1m' },
  { key: '3m', label: '3M', testID: 'finance-range-3m' },
  { key: '6m', label: '6M', testID: 'finance-range-6m' },
  { key: '12m', label: '1Y', testID: 'finance-range-12m' },
  { key: 'ytd', label: 'YTD', testID: 'finance-range-ytd' },
] as const satisfies readonly { key: RangePreset; label: string; testID: string }[];

const PERIOD_TITLES: Record<GroupBy, string> = {
  day: 'By day',
  month: 'By month',
  week: 'By week',
};

/** The range's spending, or one bucket's while it is being read off the chart. */
function SpendingChart({
  currency,
  groupBy,
  points,
}: {
  currency: string;
  groupBy: GroupBy;
  points: ReturnType<typeof fillBuckets>;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const money = (amount: number) => formatFinanceMoney(amount, currency);
  const { income, net, spent } = totals(points);
  const reading = selected === null ? undefined : points[selected];
  const series = { color: 'primary' as const, values: points.map((point) => point.spent) };
  const name = (index: number) => bucketLabel(points.at(index)?.date ?? '', groupBy);
  return (
    <>
      <Figure
        label={reading ? bucketLabel(reading.date, groupBy) : 'Spent'}
        testID="finance-spent"
        value={money(reading ? reading.spent : spent)}
      />
      <TrendChart
        {...(points.length > MAX_BARS ? { lines: [series] } : { bars: series })}
        describe={(index) => `${name(index)}, ${money(points[index]?.spent ?? 0)}`}
        ends={[name(0), points.length > 1 ? name(-1) : '']}
        label={`Spending per ${groupBy}, ${money(spent)} in all`}
        onSelect={setSelected}
        selected={selected}
        testID="finance-spending-chart"
      />
      <RowGroup>
        <GroupRow
          title="Income"
          trailing=<Money amount={reading ? reading.income : income} currency={currency} signed />
        />
        <GroupRow
          title="Net"
          trailing=<Money
            amount={reading ? reading.income - reading.spent : net}
            currency={currency}
            signed
          />
        />
        <GroupRow
          title={`Per ${groupBy}`}
          trailing=<Money amount={spent / Math.max(1, points.length)} currency={currency} />
        />
      </RowGroup>
    </>
  );
}

function Rankings({ currency, filters }: { currency: string; filters: SpendingFilters }) {
  const tags = useTopTags(filters, currency, !filters.tag);
  const merchants = useTopMerchants(filters, currency);
  const largestTag = Math.max(0, ...(tags.data ?? []).map((tag) => tag.amount));
  const largestMerchant = Math.max(0, ...(merchants.data ?? []).map((item) => item.totalSpent));
  return (
    <>
      <RowGroup title="Top tags">
        {tags.isError && !tags.data ? (
          <RetryRow onRetry={tags.refetch} testID="finance-tags-retry" title="Tags unavailable" />
        ) : null}
        {(filters.tag ? [] : (tags.data ?? [])).map(({ amount, tag, transactionCount }) => (
          <MeterRow
            detail={timesLabel(transactionCount)}
            fraction={largestTag > 0 ? amount / largestTag : 0}
            key={tag}
            testID={`finance-tag-${tag}`}
            title={tag}
            value={formatFinanceMoney(amount, currency)}
          />
        ))}
      </RowGroup>
      <RowGroup title="Top merchants">
        {merchants.isError && !merchants.data ? (
          <RetryRow
            onRetry={merchants.refetch}
            testID="finance-merchants-retry"
            title="Merchants unavailable"
          />
        ) : null}
        {merchants.data?.map(({ name, totalSpent, transactionCount }) => (
          <MeterRow
            detail={timesLabel(transactionCount)}
            fraction={largestMerchant > 0 ? totalSpent / largestMerchant : 0}
            key={name}
            testID={`finance-merchant-${name}`}
            title={name}
            value={formatFinanceMoney(totalSpent, currency)}
          />
        ))}
      </RowGroup>
    </>
  );
}

function Breakdown({
  currency,
  data,
  filters,
  groupBy,
}: {
  currency: string;
  data: readonly SeriesPoint[];
  filters: SpendingFilters;
  groupBy: GroupBy;
}) {
  const router = useRouter();
  const [shown, setShown] = useState(ROWS_AT_FIRST);
  const [today] = useState(() => isoDay(new Date()));
  const newestFirst = [...data].sort((a, b) => b.date.localeCompare(a.date));
  const change = findLargestCompleteSpendingChange({
    data,
    from: filters.from,
    groupBy,
    to: filters.to,
    today,
  });
  const money = (amount: number) => formatFinanceMoney(Math.abs(amount), currency);
  return (
    <RowGroup testID="finance-breakdown" title={PERIOD_TITLES[groupBy]}>
      {change && change.delta !== 0 ? (
        <GroupRow
          subtitle={`${bucketLabel(change.previous.date, groupBy)} to ${bucketLabel(change.current.date, groupBy)}`}
          testID="finance-biggest-change"
          title="Biggest change"
          trailing={
            <AppText variant="numeric">
              {`${change.delta > 0 ? '+' : '−'}${money(change.delta)}`}
            </AppText>
          }
        />
      ) : null}
      {newestFirst.slice(0, shown).map(({ count, date, expenses, income }) => {
        const title = bucketLabel(date, groupBy);
        const subtitle = [timesLabel(count), income > 0 ? `${money(income)} in` : null]
          .filter(Boolean)
          .join(' · ');
        return (
          <GroupRow
            accessibilityLabel={`${title}, ${money(expenses)} spent, ${subtitle}`}
            key={date}
            // Only a month has a screen of its own.
            onPress={
              groupBy === 'month' ? () => router.push(getFinanceMonthRoute(date)) : undefined
            }
            subtitle={subtitle}
            testID={`finance-period-${date}`}
            title={title}
            trailing=<Money amount={Math.abs(expenses)} currency={currency} />
            trailingIcon={groupBy === 'month' ? 'chevron' : undefined}
          />
        );
      })}
      {newestFirst.length > shown ? (
        <GroupRow
          muted
          onPress={() => setShown((current) => current + ROWS_PER_PAGE)}
          testID="finance-breakdown-more"
          title="Show more"
        />
      ) : null}
    </RowGroup>
  );
}

/** Where does the money go? */
export function AnalyticsScreen() {
  const { mutedForeground } = useAppTheme().colors;
  const refresh = useFinanceRefresh();
  const [range, setRange] = useState<RangePreset | 'custom'>('1m');
  // A custom range keeps the grouping of the preset it started from.
  const [preset, setPreset] = useState<RangePreset>('1m');
  const [dates, setDates] = useState(() => presetRange('1m', new Date()));
  const [account, setAccount] = useState<string>();
  const [tag, setTag] = useState<string>();
  const [chosenGroupBy, setGroupBy] = useState<GroupBy>();
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const accounts = useFinanceAccountList().data?.accounts ?? [];
  const tags = useFinanceTags().data ?? [];

  const groupBy = chosenGroupBy ?? defaultGroupBy(preset);
  const filters: SpendingFilters = {
    account,
    from: isoDay(dates.from),
    tag,
    to: isoDay(dates.to),
  };
  const series = useSpendingSeries({ ...filters, groupBy }, chosenCurrency);
  const { currency, data } = series;
  // Everything read off one result starts over when the question changes.
  const question = JSON.stringify([filters, groupBy, currency]);

  const applied = [
    {
      clear: () => setAccount(undefined),
      id: 'account',
      label: accounts.find(({ id }) => id === account)?.name,
    },
    { clear: () => setTag(undefined), id: 'tag', label: tags.find(({ id }) => id === tag)?.name },
  ].filter(({ label }) => label);

  const selectRange = (next: RangePreset) => {
    setRange(next);
    setPreset(next);
    setDates(presetRange(next, new Date()));
  };

  return (
    <AppScreen {...refresh} testID="finance-analytics-screen">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="slider.horizontal.3"
              label="Filters"
              onPress={() => setFiltersOpen(true)}
              testID="finance-filters"
            />
          ),
        }}
      />
      <Segmented<RangePreset | 'custom'>
        onChange={(next) => {
          if (next !== 'custom') {
            selectRange(next);
          }
        }}
        options={[...RANGES]}
        value={range}
      />
      {applied.length > 0 ? (
        <Row gap={8} justify="center" wrap>
          {applied.map(({ clear, id, label }) => (
            <Chip
              icon="xmark"
              key={id}
              label={label ?? ''}
              onPress={clear}
              testID={`finance-clear-${id}`}
              tone="card"
            />
          ))}
        </Row>
      ) : null}
      <CurrencyChip currencies={series.currencies} onChange={setChosenCurrency} value={currency} />
      {data && currency ? (
        <>
          <SpendingChart
            currency={currency}
            groupBy={groupBy}
            key={`chart-${question}`}
            points={fillBuckets(data, { from: filters.from, groupBy, to: filters.to })}
          />
          <Rankings currency={currency} filters={filters} />
          <Breakdown
            currency={currency}
            data={data}
            filters={filters}
            groupBy={groupBy}
            key={`breakdown-${question}`}
          />
        </>
      ) : series.isError ? (
        <RowGroup>
          <RetryRow
            onRetry={series.refetch}
            testID="finance-analytics-retry"
            title="Analytics unavailable"
          />
        </RowGroup>
      ) : (
        <Column align="center" justify="center" minHeight={CHART_HEIGHT}>
          {data ? (
            <AppText tone="mutedForeground">Nothing in this range</AppText>
          ) : (
            <ActivityIndicator color={mutedForeground} />
          )}
        </Column>
      )}
      <AnalyticsFilterSheet
        account={account}
        accounts={accounts}
        dates={dates}
        groupBy={groupBy}
        onAccountChange={setAccount}
        onClose={() => setFiltersOpen(false)}
        onDatesChange={(next) => {
          setRange('custom');
          setDates(next);
        }}
        onGroupByChange={setGroupBy}
        onReset={() => {
          setAccount(undefined);
          setTag(undefined);
          setGroupBy(undefined);
          selectRange(preset);
        }}
        onTagChange={setTag}
        tag={tag}
        tags={tags}
        visible={filtersOpen}
      />
    </AppScreen>
  );
}
