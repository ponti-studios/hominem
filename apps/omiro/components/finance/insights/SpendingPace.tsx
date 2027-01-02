import { buildSpendingPace, isoDay } from '@hominem/utils/finance';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Column, Row } from '~/components/ui/layout';
import { GroupRow, RowGroup } from '~/components/ui/screen-kit';
import { useSpendingSeries } from '~/services/finance/use-finance-insights';
import { getFinanceMonthRoute } from '~/services/navigation/routes';

import { formatFinanceMoney } from '../finance-format';
import { shortDay } from './insights-format';
import { CurrencyChip, Money, RetryRow } from './parts';
import { totals } from './series';
import { CHART_HEIGHT, TrendChart } from './TrendChart';

const monthName = (date: Date) => date.toLocaleDateString('en-US', { month: 'long' });

/** One month's running total, which also names its line in the chart. */
function PaceFigure({
  amount,
  currency,
  dashed = false,
  label,
  testID,
}: {
  amount: number | null;
  currency: string;
  dashed?: boolean;
  label: string;
  testID: string;
}) {
  const { mutedForeground, primary } = useAppTheme().colors;
  const value = amount === null ? '—' : formatFinanceMoney(amount, currency);
  return (
    <Column
      accessible
      accessibilityLabel={`${label}, ${value}`}
      fill
      gap={2}
      minWidth={0}
      testID={testID}
    >
      <Row align="center" gap={6}>
        <Svg height={2} width={16}>
          <Line
            stroke={dashed ? mutedForeground : primary}
            strokeDasharray={dashed ? '4 2' : undefined}
            strokeWidth={4}
            x1={0}
            x2={16}
            y1={1}
            y2={1}
          />
        </Svg>
        <AppText numberOfLines={1} tone="mutedForeground" variant="footnote">
          {label}
        </AppText>
      </Row>
      <AppText
        adjustsFontSizeToFit
        numberOfLines={1}
        numeric
        tone={dashed ? 'mutedForeground' : 'foreground'}
        variant="title2"
      >
        {value}
      </AppText>
    </Column>
  );
}

/** What has gone out this month against the same day of last month. */
export function SpendingPace() {
  const router = useRouter();
  const { mutedForeground } = useAppTheme().colors;
  const [today] = useState(() => new Date());
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const [selected, setSelected] = useState<number | null>(null);
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const series = useSpendingSeries(
    { from: isoDay(lastMonth), groupBy: 'day', to: isoDay(today) },
    chosenCurrency,
  );
  const { currency, data } = series;

  if (series.isError) {
    return (
      <RowGroup>
        <RetryRow
          onRetry={series.refetch}
          testID="finance-pace-retry"
          title="Spending unavailable"
        />
      </RowGroup>
    );
  }
  if (!data) {
    return (
      <Column align="center" justify="center" minHeight={CHART_HEIGHT}>
        <ActivityIndicator color={mutedForeground} />
      </Column>
    );
  }
  if (!currency) {
    return null;
  }

  const { points, previousSpent, spent } = buildSpendingPace(today, data, data);
  const month = isoDay(today).slice(0, 7);
  const thisMonth = data.filter(({ date }) => date.startsWith(month));
  const { net } = totals(thisMonth.map(({ expenses, income }) => ({ income, spent: expenses })));
  const reading = selected === null ? undefined : points[selected];
  const dayLabel = (of: Date, day: number) =>
    shortDay(isoDay(new Date(of.getFullYear(), of.getMonth(), day)));
  const money = (amount: number | null) =>
    amount === null ? 'nothing yet' : formatFinanceMoney(amount, currency);

  return (
    <Column gap={8}>
      <CurrencyChip currencies={series.currencies} onChange={setChosenCurrency} value={currency} />
      <RowGroup testID="finance-pace">
        <Column gap={12} padding={14}>
          <Row gap={12}>
            <PaceFigure
              amount={reading ? reading.current : spent}
              currency={currency}
              label={reading ? dayLabel(today, reading.day) : monthName(today)}
              testID="finance-pace-spent"
            />
            <PaceFigure
              amount={reading ? reading.previous : previousSpent}
              currency={currency}
              dashed
              label={dayLabel(lastMonth, reading?.day ?? today.getDate())}
              testID="finance-pace-previous"
            />
          </Row>
          <TrendChart
            describe={(index) => {
              const point = points[index];
              return point
                ? `Day ${point.day}, ${money(point.current)}, last month ${money(point.previous)}`
                : '';
            }}
            ends={['1', String(points.length)]}
            label={`Spending in ${monthName(today)}, ${money(spent)}, against ${money(previousSpent)} by this day last month`}
            lines={[
              { color: 'primary', values: points.map((point) => point.current) },
              { color: 'mutedForeground', dashed: true, values: points.map((p) => p.previous) },
            ]}
            onSelect={setSelected}
            selected={selected}
            testID="finance-pace-chart"
          />
        </Column>
        <GroupRow
          accessibilityLabel={`Net this month, ${money(net)}`}
          onPress={() => router.push(getFinanceMonthRoute(month))}
          testID="finance-open-month"
          title="Net"
          trailing=<Money amount={net} currency={currency} signed />
          trailingIcon="chevron"
        />
      </RowGroup>
    </Column>
  );
}
