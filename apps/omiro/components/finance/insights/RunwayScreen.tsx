import {
  lostMonthsLabel,
  monthlyBurn,
  monthsAfterSpending,
  monthsLabel,
  RUNWAY_DANGER_MONTHS,
  RUNWAY_SCALE_MONTHS,
  RUNWAY_WARNING_MONTHS,
  runOutLabel,
  runwayMonths,
  runwayTone,
} from '@hominem/utils/finance';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Chip } from '~/components/ui/chip';
import { EmptyState } from '~/components/ui/EmptyState';
import { Column, Row } from '~/components/ui/layout';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import type { RunwayForecast } from '~/services/finance/insights-schema';
import { useFinanceRefresh, useRunwayForecast } from '~/services/finance/use-finance-insights';
import { FINANCE_BUDGETS_ROUTE } from '~/services/navigation/routes';

import { formatFinanceMoney } from '../finance-format';
import { currencySymbol, parseAmount } from './insights-format';
import {
  AmountInput,
  Figure,
  ForecastCurrencyRow,
  Meter,
  Money,
  SheetHeader,
  TONES,
} from './parts';

const QUICK_AMOUNTS = [500, 1000, 5000, 10_000];
const TICKS = [0, RUNWAY_DANGER_MONTHS, RUNWAY_WARNING_MONTHS, RUNWAY_SCALE_MONTHS];

/** The runway once `spend` more has gone. */
function forecast(runway: RunwayForecast['runway'], spend: number) {
  const recurring = monthlyBurn(runway.weeklyRecurringOutflow);
  const caps = monthlyBurn(runway.weeklyVariableAllowance);
  const burn = recurring + caps;
  const months = monthsAfterSpending(runway.startingCash, burn, spend);
  const lost = lostMonthsLabel(runwayMonths(runway.startingCash, burn), months);
  return {
    burn,
    caps,
    lost,
    months,
    recurring,
    runsOut: runOutLabel(runway.asOfDate, months),
    tone: runwayTone(months),
  };
}

type Forecast = ReturnType<typeof forecast>;

/** The label carries the unit, because "∞ months" and "1 month" both have to read right. */
function MonthsFigure({ result, testID }: { result: Forecast; testID: string }) {
  const { lost, months, runsOut, tone } = result;
  return (
    <Figure
      label="Months left"
      spoken={months === null ? 'no end in sight' : undefined}
      sub={[runsOut, lost ? `${lost} mo` : null].filter(Boolean).join(' · ')}
      testID={testID}
      tone={TONES[tone]}
      value={monthsLabel(months)}
    />
  );
}

function MonthsBar({ months, tone }: { months: number | null; tone: Forecast['tone'] }) {
  return (
    <Column accessibilityElementsHidden gap={6}>
      <Meter fraction={months === null ? 1 : months / RUNWAY_SCALE_MONTHS} tone={tone} />
      <Row>
        {TICKS.map((tick, index) => {
          const next = TICKS[index + 1];
          return next === undefined ? (
            <AppText key={tick} tone="mutedForeground" variant="caption1">
              {tick}
            </AppText>
          ) : (
            <Column flexGrow={next - tick} key={tick} style={{ flexBasis: 0 }}>
              <AppText tone="mutedForeground" variant="caption1">
                {tick}
              </AppText>
            </Column>
          );
        })}
      </Row>
    </Column>
  );
}

/** What a purchase would do, answered beside the amount as it is typed. */
function AdjustSheet({
  currencies,
  currency,
  onClose,
  onSpendChange,
  result,
  spendText,
  visible,
}: {
  currencies: readonly string[];
  currency: string;
  onClose: () => void;
  onSpendChange: (text: string) => void;
  result: Forecast;
  spendText: string;
  visible: boolean;
}) {
  return (
    <BottomSheet onClose={onClose} testID="finance-adjust-sheet" visible={visible}>
      <Column gap={14}>
        <SheetHeader title="Spend" />
        <AmountInput
          currency={currency}
          label="Spend"
          onChangeText={onSpendChange}
          testID="finance-adjust-spend"
          value={spendText}
        />
        <Row gap={8} justify="center" wrap>
          {QUICK_AMOUNTS.map((amount) => (
            <Chip
              key={amount}
              label={`${currencySymbol(currency)}${amount >= 1000 ? `${amount / 1000}k` : amount}`}
              onPress={() => onSpendChange(String(amount))}
              testID={`finance-adjust-${amount}`}
              tone={spendText === String(amount) ? 'selected' : 'tonal'}
            />
          ))}
        </Row>
        <MonthsFigure result={result} testID="finance-adjust-months" />
        <RowGroup>
          {currencies.length > 1 ? (
            <ForecastCurrencyRow currencies={currencies} value={currency} />
          ) : null}
        </RowGroup>
      </Column>
    </BottomSheet>
  );
}

/** How long does the cash last? */
export function RunwayScreen() {
  const router = useRouter();
  const { data, isError, refetch } = useRunwayForecast();
  const refresh = useFinanceRefresh();
  const [adjusting, setAdjusting] = useState(false);
  const [spendText, setSpendText] = useState('');

  if (!data) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Runway unavailable"
        />
      </AppScreen>
    );
  }

  const { runway, settings } = data;
  const { currencies, currencyCode: currency } = settings;
  if (!currency) {
    return (
      <AppScreen {...refresh} testID="finance-runway-screen">
        {currencies.length > 0 ? (
          <>
            <Figure label="Months left" testID="finance-runway-months" value="—" />
            <RowGroup>
              <ForecastCurrencyRow currencies={currencies} value={currency} />
            </RowGroup>
          </>
        ) : (
          <EmptyState icon="clock" title="No cash accounts" />
        )}
      </AppScreen>
    );
  }

  const spend = Math.max(0, parseAmount(spendText) ?? 0);
  const result = forecast(runway, spend);
  const excluded = currencies.filter((code) => code !== currency);
  return (
    <AppScreen {...refresh} testID="finance-runway-screen">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="slider.horizontal.3"
              label="Adjust"
              onPress={() => setAdjusting(true)}
              testID="finance-adjust"
            />
          ),
        }}
      />
      <MonthsFigure result={result} testID="finance-runway-months" />
      <MonthsBar months={result.months} tone={result.tone} />
      <RowGroup>
        <GroupRow
          subtitle={excluded.length > 0 ? `Without ${excluded.join(', ')}` : undefined}
          testID="finance-runway-cash"
          title="Cash"
          trailing=<Money amount={runway.startingCash} currency={currency} />
        />
        {spend > 0 ? (
          <GroupRow
            accessibilityLabel={`Spend, ${formatFinanceMoney(spend, currency)}`}
            onPress={() => setAdjusting(true)}
            testID="finance-runway-spend"
            title="Spend"
            trailing=<Money amount={-spend} currency={currency} />
            trailingIcon="chevron"
          />
        ) : null}
      </RowGroup>
      <RowGroup title="Each month">
        <GroupRow
          title="Recurring"
          trailing=<Money amount={result.recurring} currency={currency} />
        />
        <GroupRow
          accessibilityLabel={`Caps, ${formatFinanceMoney(result.caps, currency)}`}
          onPress={() => router.push(FINANCE_BUDGETS_ROUTE)}
          testID="finance-runway-caps"
          title="Caps"
          trailing=<Money amount={result.caps} currency={currency} />
          trailingIcon="chevron"
        />
        <GroupRow
          testID="finance-runway-burn"
          title="Burn"
          trailing=<Money amount={result.burn} currency={currency} />
        />
      </RowGroup>
      <AdjustSheet
        currencies={currencies}
        currency={currency}
        onClose={() => setAdjusting(false)}
        onSpendChange={setSpendText}
        result={result}
        spendText={spendText}
        visible={adjusting}
      />
    </AppScreen>
  );
}
