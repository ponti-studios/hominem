import { addDays, type PlanItem, type PlanRepeat } from '@hominem/utils/finance';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { confirmRemoval } from '~/components/places/prompts';
import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Button } from '~/components/ui/button';
import { EmptyState } from '~/components/ui/EmptyState';
import { Column, Row } from '~/components/ui/layout';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  InputRow,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import {
  useAffordabilityContext,
  useFinanceRefresh,
} from '~/services/finance/use-finance-insights';
import { projectPlan, usePlan } from '~/services/finance/use-plan';
import { getFinancePlanItemRoute } from '~/services/navigation/routes';

import { formatFinanceMoney } from '../finance-format';
import { parseAmount, shortDay } from './insights-format';
import { LowPointFigure } from './LowPointFigure';
import { ForecastCurrencyRow, Money, SheetHeader, TONES, useAmountText } from './parts';
import { TrendChart } from './TrendChart';

const REPEATS: Record<PlanRepeat, string | null> = {
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  once: null,
  weekly: 'Weekly',
};

type Plan = ReturnType<typeof usePlan>;
type Projection = NonNullable<ReturnType<typeof projectPlan>>;

/** The low point, or the day under the finger, over the line it comes from. */
function CashLine({
  currency,
  projection,
  reserve,
  today,
}: {
  currency: string;
  projection: Projection;
  reserve: number;
  today: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const { low, points, tone } = projection;
  const describe = (day: number) =>
    `${shortDay(addDays(today, day))}, ${formatFinanceMoney(points[day] ?? 0, currency)}`;
  return (
    <>
      <LowPointFigure
        currency={currency}
        projection={projection}
        reading={
          selected === null
            ? undefined
            : { amount: points[selected] ?? 0, date: addDays(today, selected) }
        }
        testID="finance-plan-low"
      />
      <TrendChart
        describe={describe}
        ends={['Today', shortDay(addDays(today, points.length - 1))]}
        label={`Cash for the next ${points.length - 1} days, lowest ${describe(low.day)}`}
        lines={[{ color: 'primary', values: points }]}
        marker={{ color: TONES[tone], index: low.day }}
        onSelect={setSelected}
        reference={reserve}
        selected={selected}
        testID="finance-plan-chart"
      />
    </>
  );
}

function PlanRow({ currency, item, today }: { currency: string; item: PlanItem; today: string }) {
  const router = useRouter();
  const passed = item.repeat === 'once' && item.date < today;
  const when = [shortDay(item.date), passed ? 'Already in your cash' : REPEATS[item.repeat]].filter(
    Boolean,
  );
  return (
    <GroupRow
      accessibilityLabel={[item.name, formatFinanceMoney(item.amount, currency), ...when].join(
        ', ',
      )}
      muted={passed}
      onPress={() => router.push(getFinancePlanItemRoute(item.id))}
      subtitle={when.join(' · ')}
      testID={`finance-plan-item-${item.id}`}
      title={item.name}
      trailing=<Money amount={item.amount} currency={currency} muted={passed} signed />
      trailingIcon="chevron"
    />
  );
}

function AssumptionsSheet({
  currencies,
  currency,
  onClose,
  plan,
  projection,
}: {
  currencies: readonly string[];
  currency: string;
  onClose: () => void;
  plan: Plan;
  projection: Projection | null;
}) {
  const [cashText, setCashText] = useAmountText(plan.cash);
  const [reserveText, setReserveText] = useAmountText(plan.reserve);
  return (
    <Column gap={14}>
      <SheetHeader title="Assumptions">
        <Button
          label="Start over"
          onPress={() =>
            confirmRemoval(
              'Start the plan over?',
              () => {
                onClose();
                void plan.reset();
              },
              { action: 'Start over' },
            )
          }
          size="sm"
          testID="finance-plan-reset"
          variant="ghost"
        />
      </SheetHeader>
      {projection ? (
        <LowPointFigure
          currency={currency}
          projection={projection}
          testID="finance-assumptions-low"
        />
      ) : null}
      <RowGroup>
        <InputRow
          keyboardType="decimal-pad"
          label="Cash today"
          onChangeText={(text) => {
            setCashText(text);
            void plan.setCash(parseAmount(text));
          }}
          selectTextOnFocus
          testID="finance-plan-cash"
          value={cashText}
        />
        <InputRow
          keyboardType="decimal-pad"
          label="Reserve"
          onChangeText={(text) => {
            setReserveText(text);
            void plan.setReserve(Math.max(0, parseAmount(text) ?? 0));
          }}
          selectTextOnFocus
          testID="finance-plan-reserve"
          value={reserveText}
        />
        {currencies.length > 1 ? (
          <ForecastCurrencyRow currencies={currencies} value={currency} />
        ) : null}
      </RowGroup>
    </Column>
  );
}

/** Can I afford what's coming? */
export function PlannerScreen() {
  const router = useRouter();
  const { data: context, isError, refetch } = useAffordabilityContext();
  const refresh = useFinanceRefresh();
  const plan = usePlan(context);
  const [assuming, setAssuming] = useState(false);

  if (!context) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Planner unavailable"
        />
      </AppScreen>
    );
  }

  const { availableCurrencies, currencyCode: currency } = context;
  if (!currency) {
    return (
      <AppScreen {...refresh} testID="finance-planner-screen">
        {availableCurrencies.length > 0 ? (
          <RowGroup>
            <ForecastCurrencyRow currencies={availableCurrencies} value={currency} />
          </RowGroup>
        ) : (
          <EmptyState icon="calendar" title="No cash accounts" />
        )}
      </AppScreen>
    );
  }

  const { items, today } = plan;
  const projection = projectPlan(plan, items);
  const byDate = [...items].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <AppScreen {...refresh} testID="finance-planner-screen">
      <Stack.Screen
        options={{
          headerRight: () => (
            <Row gap={8}>
              <HeaderAction
                icon="slider.horizontal.3"
                label="Assumptions"
                onPress={() => setAssuming(true)}
                testID="finance-plan-assumptions"
              />
              <HeaderAction
                label="Add"
                onPress={() => router.push(getFinancePlanItemRoute())}
                testID="finance-plan-add"
              />
            </Row>
          ),
        }}
      />
      {projection ? (
        <CashLine
          currency={currency}
          projection={projection}
          reserve={plan.reserve}
          today={today}
        />
      ) : (
        <RowGroup>
          <GroupRow
            onPress={() => setAssuming(true)}
            testID="finance-plan-set-cash"
            title="Cash today"
            trailing={
              <AppText tone="mutedForeground" variant="subhead">
                Add
              </AppText>
            }
          />
        </RowGroup>
      )}
      <RowGroup testID="finance-plan-items" title="Planned">
        {byDate.length > 0 ? (
          byDate.map((item) => (
            <PlanRow currency={currency} item={item} key={item.id} today={today} />
          ))
        ) : (
          <GroupRow
            leading="plus"
            onPress={() => router.push(getFinancePlanItemRoute())}
            testID="finance-plan-add-first"
            title="Plan something"
          />
        )}
      </RowGroup>
      <BottomSheet
        onClose={() => setAssuming(false)}
        testID="finance-assumptions-sheet"
        visible={assuming}
      >
        {/* Keyed by currency: each has its own cash and reserve. */}
        <AssumptionsSheet
          currencies={availableCurrencies}
          currency={currency}
          key={currency}
          onClose={() => setAssuming(false)}
          plan={plan}
          projection={projection}
        />
      </BottomSheet>
    </AppScreen>
  );
}
