import { Alert, Text, TextInput } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import type { KitchenSnapshot, KitchenStock } from '~/services/health/health-types';

import { slugify } from './health-tools';
import { HealthBadge, HealthGroup, HealthInputRow, HealthRow } from './health-ui';

type Meal = KitchenSnapshot['meals'][number];

/** Meal history. Undo is one tap on the row, confirmed. */
export function KitchenMealList({
  busy,
  meals,
  onUndo,
}: {
  busy: boolean;
  meals: Meal[];
  onUndo: (meal: Meal) => void;
}) {
  const styles = useStyles((theme) => ({
    undo: { ...theme.textVariants.chip, color: theme.colors.primaryText },
  }));
  return (
    <HealthGroup>
      {meals.map((entry) => (
        <HealthRow
          key={entry.id}
          muted={entry.undone}
          onPress={
            entry.reversible && !entry.undone && !busy
              ? () =>
                  Alert.alert('Undo this meal?', 'Its ingredients will go back into stock.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Undo meal', style: 'destructive', onPress: () => onUndo(entry) },
                  ])
              : undefined
          }
          subtitle={`${entry.ingredients} · ${new Date(entry.at).toLocaleDateString()}`}
          testID={`health-kitchen-undo-${slugify(entry.label)}`}
          title={entry.label}
          trailing={
            entry.undone ? (
              <HealthBadge tone="warn">Undone</HealthBadge>
            ) : entry.reversible ? (
              <Text style={styles.undo}>Undo</Text>
            ) : null
          }
        />
      ))}
    </HealthGroup>
  );
}

/** Log a meal by tapping stock you have. A tapped row takes the amount used. */
export function KitchenMealForm({
  meal,
  onMeal,
  onPart,
  parts,
  stock,
}: {
  meal: string;
  onMeal: (next: string) => void;
  onPart: (id: number, value: string | null) => void;
  parts: Record<number, string>;
  stock: KitchenStock[];
}) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    amount: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.sans,
      fontSize: 17,
      fontVariant: ['tabular-nums'],
      minWidth: 56,
      paddingVertical: 4,
      textAlign: 'right',
    },
    unit: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
  }));
  const available = stock.filter((item) => item.quantity > 0);
  return (
    <>
      <HealthGroup>
        <HealthInputRow
          maxLength={100}
          onChangeText={onMeal}
          placeholder="Meal name"
          testID="health-kitchen-meal-name"
          value={meal}
        />
      </HealthGroup>
      <HealthGroup title="Used">
        {available.map((item) => {
          const picked = Object.hasOwn(parts, item.id);
          const slug = slugify(item.name);
          return (
            <HealthRow
              accessibilityLabel={picked ? `Remove ${item.name}` : `Add ${item.name} to meal`}
              key={item.id}
              muted={!picked}
              onPress={() => onPart(item.id, picked ? null : '')}
              testID={
                picked
                  ? `health-kitchen-remove-ingredient-${slug}`
                  : `health-kitchen-add-ingredient-${slug}`
              }
              title={item.name}
              trailing={
                picked ? (
                  <>
                    <TextInput
                      accessibilityLabel={`Amount used (${item.unit})`}
                      autoFocus
                      keyboardType="decimal-pad"
                      maxLength={16}
                      onChangeText={(value) => onPart(item.id, value)}
                      placeholder="0"
                      placeholderTextColor={mutedForeground}
                      style={styles.amount}
                      testID={`health-kitchen-ingredient-amount-${slug}`}
                      value={parts[item.id] ?? ''}
                    />
                    <Text style={styles.unit}>{item.unit}</Text>
                  </>
                ) : (
                  <Text style={styles.unit}>{`${item.quantity} ${item.unit}`}</Text>
                )
              }
            />
          );
        })}
      </HealthGroup>
    </>
  );
}
