import type { KitchenStock } from '@hominem/rpc/types';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Keyboard } from 'react-native';

import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import {
  Badge,
  RowGroup,
  HeaderAction,
  Notice,
  GroupRow,
  AppScreen,
  Segmented,
} from '~/components/ui/screen-kit';
import {
  useHealthKitchen,
  useKitchenEdits,
  type KitchenEdit,
} from '~/services/health/use-health-kitchen';

import { parseKitchenAmount, slugify } from './health-tools';
import { KitchenMealForm, KitchenMealList } from './KitchenMeals';
import { KitchenStockSheet, type StockSheetTarget } from './KitchenStockSheet';
import { messageFor, useKitchenSave } from './use-kitchen-save';

type KitchenTab = 'stock' | 'activity' | 'meal';

const SCREEN_TEST_ID = 'health-kitchen-screen';

function stockTone(item: KitchenStock) {
  return item.quantity <= 0 ? 'bad' : null;
}

function KitchenStockList({
  onSelect,
  stock,
}: {
  onSelect: (item: KitchenStock) => void;
  stock: KitchenStock[];
}) {
  return (
    <RowGroup testID="health-kitchen-stock">
      {stock.map((item) => {
        const tone = stockTone(item);
        return (
          <GroupRow
            key={item.id}
            onPress={() => onSelect(item)}
            testID={`health-kitchen-item-${slugify(item.name)}`}
            title={item.name}
            trailing={
              tone ? (
                <Badge tone={tone}>Out</Badge>
              ) : (
                <AppText
                  variant="subhead"
                  tone="mutedForeground"
                >{`${item.quantity} ${item.unit}`}</AppText>
              )
            }
          />
        );
      })}
    </RowGroup>
  );
}

function KitchenTabs({ tab, onSwitch }: { tab: KitchenTab; onSwitch: (tab: KitchenTab) => void }) {
  if (tab === 'meal') {
    return null;
  }
  return (
    <Segmented<'stock' | 'activity'>
      onChange={onSwitch}
      options={[
        { key: 'stock', label: 'Stock', testID: 'health-kitchen-tab-stock' },
        { key: 'activity', label: 'Meals', testID: 'health-kitchen-tab-activity' },
      ]}
      value={tab}
    />
  );
}

function KitchenActivity({
  busy,
  meals,
  onLogMeal,
  onUndo,
}: {
  busy: boolean;
  meals: Parameters<typeof KitchenMealList>[0]['meals'];
  onLogMeal: () => void;
  onUndo: Parameters<typeof KitchenMealList>[0]['onUndo'];
}) {
  return (
    <>
      <KitchenMealList busy={busy} meals={meals} onUndo={onUndo} />
      <Button
        label="Log a meal"
        onPress={onLogMeal}
        size="lg"
        testID="health-kitchen-activity-log-meal"
      />
    </>
  );
}

function resolveKitchenError(sheet: StockSheetTarget | null, error: string, queryError: string) {
  if (sheet) {
    return queryError;
  }
  return error || queryError;
}

function KitchenLoading() {
  return (
    <AppScreen testID={SCREEN_TEST_ID}>
      <AppText variant="subhead" tone="mutedForeground">
        …
      </AppText>
    </AppScreen>
  );
}

export function KitchenScreen() {
  const snapshotQuery = useHealthKitchen();
  const { busy, error, save, setError } = useKitchenSave();
  const edits = useKitchenEdits();
  const snapshot = snapshotQuery.data;
  const [tab, setTab] = useState<KitchenTab>('stock');
  const [sheet, setSheet] = useState<StockSheetTarget | null>(null);
  const [meal, setMeal] = useState('');
  const [parts, setParts] = useState<Record<number, string>>({});

  const stock = snapshot?.stock ?? [];
  const meals = snapshot?.meals ?? [];
  const selected = stock.filter((item) => Object.hasOwn(parts, item.id));

  const switchTo = (next: KitchenTab) => {
    Keyboard.dismiss();
    setTab(next);
    setError('');
  };

  const setPart = (id: number, value: string | null) => {
    setParts((previous) => {
      const next = { ...previous };
      if (value === null) {
        delete next[id];
      } else {
        next[id] = value;
      }
      return next;
    });
  };

  const saveStock = (edit: KitchenEdit) => save(() => edit);

  const saveMeal = async () => {
    const saved = await save(() =>
      edits.logMeal({
        name: meal,
        ingredients: selected.map((item) => ({
          item: String(item.id),
          amount: parseKitchenAmount(parts[item.id] ?? ''),
        })),
      }),
    );
    if (saved) {
      setMeal('');
      setParts({});
      switchTo('activity');
    }
  };

  if (snapshotQuery.isPending && !snapshot) {
    return <KitchenLoading />;
  }

  if (snapshotQuery.isError && !snapshot) {
    return (
      <AppScreen testID={SCREEN_TEST_ID}>
        <Notice>{messageFor(snapshotQuery.error, 'Kitchen couldn’t load.')}</Notice>
        <Button
          label="Try again"
          onPress={() => {
            void snapshotQuery.refetch();
          }}
          testID="health-kitchen-retry"
        />
      </AppScreen>
    );
  }

  const queryError = snapshotQuery.isError
    ? messageFor(snapshotQuery.error, 'Couldn’t load the kitchen.')
    : '';
  const shownError = resolveKitchenError(sheet, error, queryError);

  return (
    <AppScreen
      onRefresh={() => {
        void snapshotQuery.refetch();
      }}
      refreshing={snapshotQuery.isRefetching}
      testID={SCREEN_TEST_ID}
    >
      <Stack.Screen
        options={{
          headerRight: () =>
            tab === 'meal' ? null : (
              <HeaderAction
                label="New item"
                onPress={() => setSheet({ kind: 'new' })}
                testID="health-kitchen-new-item"
              />
            ),
        }}
      />

      <KitchenTabs onSwitch={switchTo} tab={tab} />

      {shownError ? <Notice>{shownError}</Notice> : null}

      {tab === 'stock' ? (
        <>
          <KitchenStockList onSelect={(item) => setSheet({ kind: 'item', item })} stock={stock} />
          <Button
            label="Log a meal"
            onPress={() => switchTo('meal')}
            size="lg"
            testID="health-kitchen-open-log-meal"
          />
        </>
      ) : null}

      {tab === 'activity' ? (
        <KitchenActivity
          busy={busy}
          meals={meals}
          onLogMeal={() => switchTo('meal')}
          onUndo={(entry) => {
            void save(() => edits.undoMeal(entry.id));
          }}
        />
      ) : null}

      {tab === 'meal' ? (
        <>
          <KitchenMealForm
            meal={meal}
            onMeal={setMeal}
            onPart={setPart}
            parts={parts}
            stock={stock}
          />
          <Button
            disabled={busy || !meal.trim() || selected.length === 0}
            label="Log meal"
            loading={busy}
            onPress={() => {
              void saveMeal();
            }}
            size="lg"
            testID="health-kitchen-save-meal"
          />
          <Button
            label="Cancel"
            onPress={() => switchTo('stock')}
            testID="health-kitchen-back-to-stock"
            variant="ghost"
          />
        </>
      ) : null}

      <KitchenStockSheet
        busy={busy}
        error={error}
        onClose={() => {
          setSheet(null);
          setError('');
        }}
        onSave={saveStock}
        target={sheet}
      />
    </AppScreen>
  );
}
