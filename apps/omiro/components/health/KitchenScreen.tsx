import { isObject } from '@hominem/utils';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, type ScrollViewInstance, Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { Chip } from '~/components/ui/chip';
import type { KitchenEditRequest, KitchenStock, KitchenUnit } from '~/services/health/health-types';
import {
  didServerReject,
  useApplyKitchenEdit,
  useHealthKitchen,
} from '~/services/health/use-health-kitchen';

import { parseKitchenAmount, slugify } from './health-tools';
import {
  HealthCard,
  HealthCopy,
  HealthField,
  HealthItemTitle,
  HealthNotice,
  HealthScreen,
} from './health-ui';

const UNITS: KitchenUnit[] = ['g', 'ml', 'each', 'packs'];

type KitchenTab = 'stock' | 'activity' | 'meal';
type Edit = { kind: 'new' } | { kind: 'restock' | 'count'; item: KitchenStock };

function messageFor(error: unknown, fallback: string) {
  return isObject(error) && typeof error.message === 'string' && error.message
    ? error.message
    : fallback;
}

export function KitchenScreen() {
  const snapshotQuery = useHealthKitchen();
  const applyEdit = useApplyKitchenEdit();
  const snapshot = snapshotQuery.data;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollToTop = (animated: boolean) => {
    scrollRef.current?.scrollTo({ y: 0, animated });
  };
  const lock = useRef(false);
  const pending = useRef<{ key: string; id: string } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<KitchenTab>('stock');
  const [query, setQuery] = useState('');
  const [meal, setMeal] = useState('');
  const [parts, setParts] = useState<Record<number, string>>({});
  const [edit, setEdit] = useState<Edit | null>(null);
  const [itemName, setItemName] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState<KitchenUnit>('g');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const stock = snapshot?.stock ?? [];
  const meals = snapshot?.meals ?? [];
  const selected = stock.filter((item) => Object.hasOwn(parts, item.id));
  const trimmedQuery = query.trim().toLocaleLowerCase();
  const matching = stock.filter((item) => item.name.toLocaleLowerCase().includes(trimmedQuery));
  const suggestions = matching.filter(
    (item) => item.quantity > 0 && !Object.hasOwn(parts, item.id),
  );

  const styles = useStyles((theme) => ({
    tabs: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.md,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 4,
      padding: 4,
    },
    tab: {
      alignItems: 'center',
      borderRadius: theme.borderRadii.sm,
      flex: 1,
      justifyContent: 'center',
      minHeight: 40,
    },
    activeTab: { backgroundColor: theme.colors.secondary },
    tabLabel: { ...theme.textVariants.chip, color: theme.colors.foreground },
    activeTabLabel: { color: theme.colors.primaryText },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    between: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      justifyContent: 'space-between',
    },
    itemName: { ...theme.textVariants.cardTitle, color: theme.colors.foreground, flexShrink: 1 },
    quantity: { ...theme.textVariants.callout, color: theme.colors.primaryText, fontWeight: '600' },
    ingredient: { borderColor: theme.colors.border, borderTopWidth: 1, gap: 8, paddingTop: 12 },
    unitLabel: { ...theme.textVariants.label, color: theme.colors.foreground },
    unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }));

  const switchTo = (next: KitchenTab) => {
    Keyboard.dismiss();
    setTab(next);
    setQuery('');
    setEdit(null);
    setError('');
    setNotice('');
    scrollToTop(false);
  };

  const save = async (operation: () => KitchenEditRequest, message: string, after?: () => void) => {
    if (lock.current) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const request = operation();
      const key = JSON.stringify(request);
      if (pending.current && pending.current.key !== key) {
        setError('A previous save is unconfirmed. Retry it before making another change.');
        return;
      }
      const id = pending.current?.id ?? randomUUID();
      pending.current = { id, key };
      await applyEdit.mutateAsync({ id, request });
      pending.current = undefined;
      setError('');
      setNotice(message);
      Keyboard.dismiss();
      after?.();
    } catch (err) {
      if (didServerReject(err)) {
        pending.current = undefined;
      }
      setError(messageFor(err, 'Couldn’t save. Try again.'));
    } finally {
      lock.current = false;
      setBusy(false);
      scrollToTop(true);
    }
  };

  const begin = (next: Edit) => {
    setEdit(next);
    setItemName('');
    setError('');
    setNotice('');
    setQty(next.kind === 'count' ? String(next.item.quantity) : '');
    scrollToTop(true);
  };

  const removePart = (id: number) => {
    setParts((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const screenTestID = 'health-kitchen-screen';

  if (snapshotQuery.isPending && !snapshot) {
    return (
      <HealthScreen testID={screenTestID}>
        <HealthCopy>Opening your kitchen…</HealthCopy>
      </HealthScreen>
    );
  }

  if (snapshotQuery.isError && !snapshot) {
    return (
      <HealthScreen testID={screenTestID}>
        <HealthNotice tone="error">
          {messageFor(snapshotQuery.error, 'Kitchen couldn’t load.')}
        </HealthNotice>
        <Button
          label="Try again"
          onPress={() => {
            void snapshotQuery.refetch();
          }}
          testID="health-kitchen-retry"
        />
      </HealthScreen>
    );
  }

  const queryError = snapshotQuery.isError
    ? messageFor(snapshotQuery.error, 'Couldn’t load the kitchen.')
    : '';
  const shownError = error || queryError;

  return (
    <HealthScreen
      onRefresh={() => {
        setNotice('');
        void snapshotQuery.refetch();
      }}
      refreshing={snapshotQuery.isRefetching}
      scrollRef={scrollRef}
      testID={screenTestID}
    >
      <HealthCopy>
        {tab === 'stock'
          ? 'What’s on hand, ready for the next meal.'
          : tab === 'activity'
            ? 'Recent meals and the ingredients used.'
            : 'Pick ingredients and enter how much you used.'}
      </HealthCopy>

      {tab === 'meal' ? (
        <Button
          label="Back to stock"
          onPress={() => switchTo('stock')}
          testID="health-kitchen-back-to-stock"
          variant="ghost"
        />
      ) : (
        <View accessibilityRole="tablist" style={styles.tabs}>
          {(['stock', 'activity'] as const).map((entry) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === entry }}
              key={entry}
              onPress={() => switchTo(entry)}
              style={[styles.tab, tab === entry ? styles.activeTab : null]}
              testID={`health-kitchen-tab-${entry}`}
            >
              <Text style={[styles.tabLabel, tab === entry ? styles.activeTabLabel : null]}>
                {entry === 'stock' ? 'Stock' : 'Activity'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {shownError ? <HealthNotice tone="error">{shownError}</HealthNotice> : null}
      {notice ? <HealthNotice tone="success">{notice}</HealthNotice> : null}

      {tab === 'stock' &&
        (edit ? (
          <HealthCard>
            <HealthItemTitle>
              {edit.kind === 'new' ? 'New stock item' : edit.item.name}
            </HealthItemTitle>
            {edit.kind === 'new' ? (
              <>
                <HealthField
                  autoCorrect={false}
                  label="Item name"
                  maxLength={100}
                  onChangeText={setItemName}
                  testID="health-kitchen-item-name"
                  value={itemName}
                />
                <Text style={styles.unitLabel}>Unit</Text>
                <View style={styles.unitRow}>
                  {UNITS.map((candidate) => (
                    <Chip
                      key={candidate}
                      label={candidate}
                      onPress={() => setUnit(candidate)}
                      testID={`health-kitchen-unit-${candidate}`}
                      tone={unit === candidate ? 'selected' : 'tonal'}
                    />
                  ))}
                </View>
              </>
            ) : null}
            <HealthField
              keyboardType="decimal-pad"
              label={
                edit.kind === 'new'
                  ? 'Starting quantity'
                  : edit.kind === 'count'
                    ? `Actual count (${edit.item.unit})`
                    : `Quantity to add (${edit.item.unit})`
              }
              maxLength={16}
              onChangeText={setQty}
              selectTextOnFocus={edit.kind === 'count'}
              testID="health-kitchen-quantity"
              value={qty}
            />
            <View style={styles.actions}>
              <Button
                disabled={busy}
                label="Save stock"
                loading={busy}
                onPress={() => {
                  void save(
                    () =>
                      edit.kind === 'new'
                        ? {
                            kind: 'new',
                            name: itemName,
                            unit,
                            amount: parseKitchenAmount(qty),
                          }
                        : {
                            kind: edit.kind,
                            item: String(edit.item.id),
                            amount: parseKitchenAmount(qty),
                          },
                    'Stock updated.',
                    () => {
                      setEdit(null);
                      setItemName('');
                      setQty('');
                    },
                  );
                }}
                testID="health-kitchen-save-stock"
              />
              <Button
                label="Cancel"
                onPress={() => {
                  setEdit(null);
                  setError('');
                }}
                testID="health-kitchen-cancel-edit"
                variant="secondary"
              />
            </View>
          </HealthCard>
        ) : (
          <>
            <View style={styles.actions}>
              <Button
                label="New item"
                onPress={() => begin({ kind: 'new' })}
                testID="health-kitchen-new-item"
              />
              <Button
                label="Log a meal"
                onPress={() => switchTo('meal')}
                testID="health-kitchen-open-log-meal"
                variant="secondary"
              />
            </View>
            <HealthField
              label="Search stock"
              onChangeText={setQuery}
              testID="health-kitchen-search"
              value={query}
            />
            {matching.length === 0 ? (
              <HealthCopy>
                {stock.length
                  ? 'No items match.'
                  : 'No stock yet. Add your first item to get started.'}
              </HealthCopy>
            ) : null}
            {matching.map((item) => (
              <HealthCard key={item.id}>
                <View style={styles.between}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.quantity}>
                    {item.quantity} {item.unit}
                  </Text>
                </View>
                <View style={styles.actions}>
                  <Button
                    label="Add stock"
                    onPress={() => begin({ kind: 'restock', item })}
                    size="sm"
                    testID={`health-kitchen-add-stock-${slugify(item.name)}`}
                    variant="secondary"
                  />
                  <Button
                    label="Set count"
                    onPress={() => begin({ kind: 'count', item })}
                    size="sm"
                    testID={`health-kitchen-set-count-${slugify(item.name)}`}
                    variant="secondary"
                  />
                </View>
              </HealthCard>
            ))}
          </>
        ))}

      {tab === 'meal' && (
        <>
          <HealthCard>
            <HealthField
              label="Meal name"
              maxLength={100}
              onChangeText={setMeal}
              testID="health-kitchen-meal-name"
              value={meal}
            />
            {selected.map((item) => (
              <View key={item.id} style={styles.ingredient}>
                <HealthItemTitle>{item.name}</HealthItemTitle>
                <HealthCopy>
                  {item.quantity} {item.unit} available
                </HealthCopy>
                <HealthField
                  keyboardType="decimal-pad"
                  label={`Amount used (${item.unit})`}
                  maxLength={16}
                  onChangeText={(value) =>
                    setParts((previous) => ({ ...previous, [item.id]: value }))
                  }
                  testID={`health-kitchen-ingredient-amount-${slugify(item.name)}`}
                  value={parts[item.id] ?? ''}
                />
                <Button
                  label={`Remove ${item.name}`}
                  onPress={() => removePart(item.id)}
                  size="sm"
                  testID={`health-kitchen-remove-ingredient-${slugify(item.name)}`}
                  variant="ghost"
                />
              </View>
            ))}
            <Button
              disabled={busy || !meal.trim() || selected.length === 0}
              label="Save meal"
              loading={busy}
              onPress={() => {
                void save(
                  () => ({
                    kind: 'meal',
                    name: meal,
                    ingredients: selected.map((item) => ({
                      item: String(item.id),
                      amount: parseKitchenAmount(parts[item.id] ?? ''),
                    })),
                  }),
                  'Meal saved. Stock updated.',
                  () => {
                    setMeal('');
                    setParts({});
                    setQuery('');
                  },
                );
              }}
              testID="health-kitchen-save-meal"
            />
          </HealthCard>
          <HealthField
            label="Find an ingredient"
            onChangeText={setQuery}
            testID="health-kitchen-find-ingredient"
            value={query}
          />
          {suggestions.length === 0 ? (
            <HealthCopy>No available ingredients match.</HealthCopy>
          ) : null}
          {suggestions.map((item) => (
            <Pressable
              accessibilityLabel={`Add ${item.name} to meal`}
              accessibilityRole="button"
              key={item.id}
              onPress={() => {
                setParts((previous) => ({ ...previous, [item.id]: '' }));
                setQuery('');
                scrollToTop(true);
              }}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              testID={`health-kitchen-add-ingredient-${slugify(item.name)}`}
            >
              <HealthCard>
                <View style={styles.between}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.quantity}>
                    + {item.quantity} {item.unit}
                  </Text>
                </View>
              </HealthCard>
            </Pressable>
          ))}
        </>
      )}

      {tab === 'activity' && (
        <>
          <Button
            label="Log a meal"
            onPress={() => switchTo('meal')}
            testID="health-kitchen-activity-log-meal"
          />
          {meals.length === 0 ? <HealthCopy>No meals logged yet.</HealthCopy> : null}
          {meals.map((entry) => (
            <HealthCard key={entry.id}>
              <View>
                <HealthItemTitle>{entry.label}</HealthItemTitle>
                <HealthCopy>{new Date(entry.at).toLocaleString()}</HealthCopy>
                <HealthCopy>{entry.ingredients}</HealthCopy>
              </View>
              {entry.undone ? (
                <HealthCopy>Undone · stock restored</HealthCopy>
              ) : entry.reversible ? (
                <Button
                  disabled={busy}
                  label={`Undo ${entry.label}`}
                  onPress={() =>
                    Alert.alert('Undo this meal?', 'Its ingredients will go back into stock.', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Undo meal',
                        style: 'destructive',
                        onPress: () => {
                          void save(
                            () => ({ kind: 'undo', meal: entry.id }),
                            'Meal undone. Stock restored.',
                          );
                        },
                      },
                    ])
                  }
                  testID={`health-kitchen-undo-${slugify(entry.label)}`}
                  variant="secondary"
                />
              ) : (
                <HealthCopy>Imported from Tracking</HealthCopy>
              )}
            </HealthCard>
          ))}
        </>
      )}
    </HealthScreen>
  );
}
