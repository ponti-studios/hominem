import { isoDay } from '@hominem/utils/finance';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { confirmRemoval } from '~/components/places/prompts';
import { useAppTheme } from '~/components/theme';
import { ControlRow } from '~/components/ui/control-row';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import { AppScreen, HeaderAction, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import type { MonthlyCap } from '~/services/finance/insights-schema';
import {
  type MonthlyCapInput,
  useBudgets,
  useFinanceRefresh,
  useMonthlyStats,
  useRemoveMonthlyCap,
  useRunwayForecast,
  useSaveMonthlyCap,
} from '~/services/finance/use-finance-insights';

import { formatFinanceMoney } from '../finance-format';
import { offerRetry, promptForCap } from './cap-prompts';
import { CategorySheet } from './CategorySheet';
import { budgetMeters, remainingLabel, usedFraction } from './insights-format';
import { Figure, ForecastCurrencyRow, Meter, MeterRow, Money, RetryRow } from './parts';

/** Every cap together against everything spent this month. */
function CapsTotal({ capped, currency }: { capped: number; currency: string }) {
  const [month] = useState(() => isoDay(new Date()).slice(0, 7));
  const { data, isError, refetch } = useMonthlyStats(month);
  if (!data) {
    return (
      <>
        <Figure
          label="Budgeted"
          testID="finance-caps-total"
          value={formatFinanceMoney(capped, currency)}
        />
        {isError ? (
          <RowGroup>
            <RetryRow onRetry={refetch} testID="finance-caps-retry" title="Spending unavailable" />
          </RowGroup>
        ) : null}
      </>
    );
  }
  const spent = Math.abs(
    data.currencyBreakdown.find(({ currencyCode }) => currencyCode === currency)?.expenses ?? 0,
  );
  const left = capped - spent;
  return (
    <Column gap={12}>
      <Figure
        label={left < 0 ? 'Over budget' : 'Left this month'}
        sub={`${formatFinanceMoney(spent, currency)} of ${formatFinanceMoney(capped, currency)}`}
        testID="finance-caps-total"
        tone={left < 0 ? 'destructiveText' : 'foreground'}
        value={formatFinanceMoney(Math.abs(left), currency)}
      />
      <Meter fraction={usedFraction(spent, capped)} tone={left < 0 ? 'danger' : 'ok'} />
    </Column>
  );
}

function Caps({ caps, onSave }: { caps: MonthlyCap[]; onSave: (cap: MonthlyCapInput) => void }) {
  const { mutedForeground } = useAppTheme().colors;
  const removeCap = useRemoveMonthlyCap();
  return (
    <RowGroup testID="finance-caps" title="Monthly caps">
      {caps.map((cap) => (
        <ControlRow
          hint="Changes the cap"
          key={cap.id}
          onPress={() =>
            promptForCap({
              category: cap.category,
              currency: cap.currencyCode,
              onAmount: (amount) => onSave({ ...cap, amount }),
              value: String(cap.amount),
            })
          }
          testID={`finance-cap-${cap.id}`}
          title={cap.category}
        >
          <Money amount={cap.amount} currency={cap.currencyCode} />
          <IconButton
            accessibilityLabel={`Remove ${cap.category} cap`}
            disabled={removeCap.isPending}
            onPress={() =>
              confirmRemoval(`Remove the ${cap.category} cap?`, () =>
                removeCap.mutate(cap.id, {
                  onError: (error) => Alert.alert('Could not remove this cap', error.message),
                }),
              )
            }
            size="md"
            testID={`finance-cap-remove-${cap.id}`}
            variant="plain"
          >
            <AppIcon name="xmark" size={14} tintColor={mutedForeground} />
          </IconButton>
        </ControlRow>
      ))}
    </RowGroup>
  );
}

/** Budgets kept elsewhere, with their own periods. They can only be read here, as on the web. */
function TrackedBudgets() {
  const { data, isError, refetch } = useBudgets();
  const currency = data?.primaryCurrency ?? '';
  return (
    <RowGroup title="Budgets">
      {isError && !data ? (
        <RetryRow onRetry={refetch} testID="finance-budgets-retry" title="Budgets unavailable" />
      ) : null}
      {(data ? budgetMeters(data) : []).map((meter) => (
        <MeterRow
          detail={[
            `${formatFinanceMoney(meter.spent, currency)} this ${meter.cadence}`,
            meter.uncounted > 0 ? `${meter.uncounted} in other currencies` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          fraction={meter.fraction}
          key={meter.id}
          over={meter.remaining < 0}
          testID={`finance-budget-${meter.id}`}
          title={meter.name}
          value={remainingLabel(meter.remaining, currency)}
        />
      ))}
    </RowGroup>
  );
}

/** How much is left to spend this month? */
export function BudgetsScreen() {
  const { data, isError, refetch } = useRunwayForecast();
  const tracked = useBudgets().data;
  const refresh = useFinanceRefresh();
  const saveCap = useSaveMonthlyCap();
  const [picking, setPicking] = useState(false);

  if (!data) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Budgets unavailable"
        />
      </AppScreen>
    );
  }

  const { budgets, categories, currencies, currencyCode } = data.settings;
  const caps = budgets.filter((cap) => cap.currencyCode === currencyCode);
  const capped = caps.reduce((sum, cap) => sum + cap.amount, 0);
  const uncapped = categories.filter(({ id }) => !caps.some((cap) => cap.categoryId === id));
  const hasTracked = tracked !== undefined && budgetMeters(tracked).length > 0;

  const save = ({ amount, categoryId, currencyCode: currency }: MonthlyCapInput) => {
    const cap = { amount, categoryId, currencyCode: currency };
    saveCap.mutate(cap, { onError: (error) => offerRetry(error, cap, save) });
  };

  return (
    <AppScreen {...refresh} testID="finance-budgets-screen">
      <Stack.Screen
        options={{
          headerRight: () =>
            currencyCode ? (
              <HeaderAction
                label="Add cap"
                onPress={() => setPicking(true)}
                testID="finance-cap-add"
              />
            ) : null,
        }}
      />
      {currencyCode && capped > 0 ? <CapsTotal capped={capped} currency={currencyCode} /> : null}
      {currencyCode === null && currencies.length > 0 ? (
        <RowGroup>
          <ForecastCurrencyRow currencies={currencies} value={currencyCode} />
        </RowGroup>
      ) : null}
      <Caps caps={caps} onSave={save} />
      <TrackedBudgets />
      {caps.length === 0 && !hasTracked ? (
        <EmptyState
          action={currencyCode ? { label: 'Add cap', onPress: () => setPicking(true) } : undefined}
          icon="checklist"
          title="No budgets yet"
        />
      ) : null}
      <CategorySheet
        categories={uncapped}
        onClose={() => setPicking(false)}
        onPick={({ id, name }) => {
          setPicking(false);
          if (currencyCode) {
            promptForCap({
              category: name,
              currency: currencyCode,
              onAmount: (amount) => save({ amount, categoryId: id, currencyCode }),
            });
          }
        }}
        visible={picking}
      />
    </AppScreen>
  );
}
