import { isoDay, type PlanItem, type PlanRepeat } from '@hominem/utils/finance';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { confirmRemoval } from '~/components/places/prompts';
import { Button } from '~/components/ui/button';
import { AppScreen, InputRow, RowGroup, ScreenStatus, Segmented } from '~/components/ui/screen-kit';
import type { AffordabilityContext } from '~/services/finance/insights-schema';
import { useAffordabilityContext } from '~/services/finance/use-finance-insights';
import { projectPlan, usePlan } from '~/services/finance/use-plan';

import { DayRow } from './DayRow';
import { localDay, parseAmount } from './insights-format';
import { LowPointFigure } from './LowPointFigure';
import { AmountInput, useAmountText } from './parts';

type Direction = 'spend' | 'income';

function PlanItemEditor({
  context,
  currency,
  id,
}: {
  context: AffordabilityContext;
  currency: string;
  id: string | undefined;
}) {
  const router = useRouter();
  const plan = usePlan(context);
  const { today } = plan;
  const [editing] = useState(() => plan.items.find((item) => item.id === id));
  // A new item starts on the last one's day, so a run of gifts is one date.
  const [lastDay] = useState(() => plan.items.at(-1)?.date ?? today);
  const [amountText, setAmountText] = useAmountText(editing ? Math.abs(editing.amount) : null);
  const [direction, setDirection] = useState<Direction>(
    editing && editing.amount > 0 ? 'income' : 'spend',
  );
  const [repeat, setRepeat] = useState<PlanRepeat>(editing?.repeat ?? 'once');
  const [name, setName] = useState(editing?.name ?? '');
  const [date, setDate] = useState(editing?.date ?? (lastDay > today ? lastDay : today));
  const [dateChosen, setDateChosen] = useState(false);

  const amount = parseAmount(amountText);
  const draft: PlanItem | null =
    amount !== null && amount > 0
      ? {
          id: editing?.id ?? 'draft',
          name: name.trim() || 'Planned',
          amount: direction === 'spend' ? -amount : amount,
          date,
          repeat,
        }
      : null;
  const others = plan.items.filter((item) => item.id !== editing?.id);
  const projection = projectPlan(plan, draft ? [...others, draft] : others);

  // A repeating plan restarts today unless a day was picked, so the first paycheck or bill can't
  // quietly land weeks after the ones it stands for.
  const changeRepeat = (next: PlanRepeat) => {
    setRepeat(next);
    if (next !== 'once' && !dateChosen && date > today) {
      setDate(today);
    }
  };

  const save = () => {
    if (!draft) {
      return;
    }
    void (editing
      ? plan.updateItem(draft)
      : plan.addItem({ amount: draft.amount, date, name: draft.name, repeat }));
    router.back();
  };

  return (
    <AppScreen editor testID="finance-plan-item-screen">
      <Stack.Screen
        options={{
          title: editing ? 'Planned' : 'New',
          headerRight: () => (
            <Button
              disabled={!draft}
              label={editing ? 'Save' : 'Add'}
              onPress={save}
              size="sm"
              testID="finance-plan-save"
              variant="ghost"
            />
          ),
        }}
      />
      <AmountInput
        autoFocus={!editing}
        currency={currency}
        label="Amount"
        onChangeText={setAmountText}
        testID="finance-plan-amount"
        value={amountText}
      />
      {projection ? (
        <LowPointFigure
          currency={currency}
          projection={projection}
          testID="finance-plan-item-low"
        />
      ) : null}
      <Segmented<Direction>
        onChange={setDirection}
        options={[
          { key: 'spend', label: 'Spend', testID: 'finance-plan-spend' },
          { key: 'income', label: 'Income', testID: 'finance-plan-income' },
        ]}
        value={direction}
      />
      <Segmented<PlanRepeat>
        onChange={changeRepeat}
        options={[
          { key: 'once', label: 'Once', testID: 'finance-plan-once' },
          { key: 'weekly', label: 'Weekly', testID: 'finance-plan-weekly' },
          { key: 'biweekly', label: '2 weeks', testID: 'finance-plan-biweekly' },
          { key: 'monthly', label: 'Monthly', testID: 'finance-plan-monthly' },
        ]}
        value={repeat}
      />
      <RowGroup>
        <InputRow
          label="Name"
          onChangeText={setName}
          placeholder="Planned"
          returnKeyType="done"
          testID="finance-plan-name"
          value={name}
        />
        <DayRow
          label={repeat === 'once' ? 'Date' : 'Starts'}
          onChange={(day) => {
            setDate(isoDay(day));
            setDateChosen(true);
          }}
          testID="finance-plan-date"
          value={localDay(date)}
        />
      </RowGroup>
      {editing ? (
        <Button
          label="Delete"
          onPress={() =>
            confirmRemoval(
              `Delete ${editing.name}?`,
              () => {
                void plan.removeItem(editing.id);
                router.back();
              },
              { action: 'Delete' },
            )
          }
          testID="finance-plan-delete"
          variant="secondary"
        />
      ) : null}
    </AppScreen>
  );
}

/** One planned amount: how much, which way, when. */
export function PlanItemScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: context, isError, refetch } = useAffordabilityContext();
  if (!context?.currencyCode) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError || context !== undefined}
          onRetry={() => {
            void refetch();
          }}
          title="Planner unavailable"
        />
      </AppScreen>
    );
  }
  return <PlanItemEditor context={context} currency={context.currencyCode} id={id} />;
}
