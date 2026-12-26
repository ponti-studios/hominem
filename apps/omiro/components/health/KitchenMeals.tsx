import type { KitchenSnapshot, KitchenStock } from '@hominem/rpc/types';
import { Alert, TextInput } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';

import { slugify } from './health-tools';
import { HealthBadge, HealthGroup, HealthInputRow, HealthRow } from './health-ui';

type Meal = KitchenSnapshot['meals'][number];

export function KitchenMealList({
  busy,
  meals,
  onUndo,
}: {
  busy: boolean;
  meals: Meal[];
  onUndo: (meal: Meal) => void;
}) {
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
              <AppText variant="chip" tone="primaryText">
                Undo
              </AppText>
            ) : null
          }
        />
      ))}
    </HealthGroup>
  );
}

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
                    <AppText variant="subhead" tone="mutedForeground">
                      {item.unit}
                    </AppText>
                  </>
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
      </HealthGroup>
    </>
  );
}
