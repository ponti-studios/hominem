import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { BottomSheet, Chip } from '~/components/ui';
import { Button } from '~/components/ui/button';
import type { KitchenStock, KitchenUnit } from '~/services/health/health-types';

import { parseKitchenAmount, slugify } from './health-tools';
import { HealthGroup, HealthInputRow, HealthNotice, HealthSegmented } from './health-ui';

const UNITS: KitchenUnit[] = ['g', 'ml', 'each', 'packs'];

function stepFor(unit: KitchenUnit) {
  return unit === 'g' || unit === 'ml' ? 50 : 1;
}

export type StockSheetTarget = { kind: 'new' } | { kind: 'item'; item: KitchenStock };

export type StockEdit =
  | { kind: 'new'; name: string; unit: KitchenUnit; amount: number }
  | { kind: 'restock' | 'count'; item: string; amount: number };

function Stepper({
  onChange,
  step,
  value,
}: {
  onChange: (next: string) => void;
  step: number;
  value: string;
}) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 20, justifyContent: 'center' },
    button: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: 22,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    glyph: { ...theme.textVariants.title2, color: theme.colors.foreground },
    input: {
      color: foreground,
      fontFamily: fontFamilies.sans,
      fontSize: 44,
      fontVariant: ['tabular-nums'],
      fontWeight: '600',
      minWidth: 110,
      textAlign: 'center',
    },
  }));
  const bump = (direction: 1 | -1) => {
    const current = Number(value.replace(',', '.'));
    const base = Number.isFinite(current) ? current : 0;
    onChange(String(Math.max(0, Number((base + direction * step).toFixed(4)))));
  };
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityLabel="Less"
        accessibilityRole="button"
        onPress={() => bump(-1)}
        style={styles.button}
        testID="health-kitchen-less"
      >
        <Text style={styles.glyph}>−</Text>
      </Pressable>
      <TextInput
        accessibilityLabel="Quantity"
        keyboardType="decimal-pad"
        maxLength={16}
        onChangeText={onChange}
        selectTextOnFocus
        style={styles.input}
        testID="health-kitchen-quantity"
        value={value}
      />
      <Pressable
        accessibilityLabel="More"
        accessibilityRole="button"
        onPress={() => bump(1)}
        style={styles.button}
        testID="health-kitchen-more"
      >
        <Text style={styles.glyph}>+</Text>
      </Pressable>
    </View>
  );
}

export function KitchenStockSheet({
  busy,
  error,
  onClose,
  onSave,
  target,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (edit: StockEdit) => Promise<boolean>;
  target: StockSheetTarget | null;
}) {
  return (
    <BottomSheet onClose={onClose} testID="health-kitchen-sheet" visible={target !== null}>
      {target ? (
        <SheetBody
          busy={busy}
          error={error}
          key={target.kind === 'new' ? 'new' : target.item.id}
          onClose={onClose}
          onSave={onSave}
          target={target}
        />
      ) : null}
    </BottomSheet>
  );
}

function StockModeControl({
  item,
  mode,
  onModeChange,
}: {
  item: KitchenStock;
  mode: 'restock' | 'count';
  onModeChange: (mode: 'restock' | 'count') => void;
}) {
  return (
    <HealthSegmented
      onChange={onModeChange}
      options={[
        {
          key: 'restock',
          label: 'Add',
          testID: `health-kitchen-add-stock-${slugify(item.name)}`,
        },
        {
          key: 'count',
          label: 'Set count',
          testID: `health-kitchen-set-count-${slugify(item.name)}`,
        },
      ]}
      value={mode}
    />
  );
}

function NewStockFields({
  name,
  onNameChange,
  onUnitChange,
  unit,
}: {
  name: string;
  onNameChange: (name: string) => void;
  onUnitChange: (unit: KitchenUnit) => void;
  unit: KitchenUnit;
}) {
  const styles = useStyles(() => ({
    units: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }));
  return (
    <>
      <HealthGroup>
        <HealthInputRow
          autoCorrect={false}
          maxLength={100}
          onChangeText={onNameChange}
          placeholder="Item name"
          testID="health-kitchen-item-name"
          value={name}
        />
      </HealthGroup>
      <View style={styles.units}>
        {UNITS.map((candidate) => (
          <Chip
            key={candidate}
            label={candidate}
            onPress={() => onUnitChange(candidate)}
            testID={`health-kitchen-unit-${candidate}`}
            tone={unit === candidate ? 'selected' : 'tonal'}
          />
        ))}
      </View>
    </>
  );
}

function stockEditFor(
  item: KitchenStock | null,
  mode: 'restock' | 'count',
  name: string,
  unit: KitchenUnit,
  qty: string,
): StockEdit {
  return item
    ? { kind: mode, item: String(item.id), amount: parseKitchenAmount(qty) }
    : { kind: 'new', name, unit, amount: parseKitchenAmount(qty) };
}

function isValidAmount(
  item: KitchenStock | null,
  mode: 'restock' | 'count',
  qty: string,
  amount: number,
) {
  if (!Number.isFinite(amount) || qty.trim() === '') {
    return false;
  }
  return !(item && mode === 'restock' && amount <= 0);
}

function previewQuantity(item: KitchenStock | null, mode: 'restock' | 'count', amount: number) {
  if (!item) {
    return null;
  }
  return mode === 'restock' ? item.quantity + amount : amount;
}

function SheetBody({
  busy,
  error,
  onClose,
  onSave,
  target,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (edit: StockEdit) => Promise<boolean>;
  target: StockSheetTarget;
}) {
  const item = target.kind === 'item' ? target.item : null;
  const [mode, setMode] = useState<'restock' | 'count'>('restock');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<KitchenUnit>('g');
  const [qty, setQty] = useState('0');
  const activeUnit = item ? item.unit : unit;
  const styles = useStyles((theme) => ({
    body: { gap: 16 },
    title: { ...theme.textVariants.title2, color: theme.colors.foreground },
    result: {
      ...theme.textVariants.subhead,
      color: theme.colors.mutedForeground,
      textAlign: 'center',
    },
    resultValue: { color: theme.colors.foreground, fontWeight: '600' },
  }));

  const amount = Number(qty.replace(',', '.'));
  const valid = isValidAmount(item, mode, qty, amount);
  const after = previewQuantity(item, mode, amount);
  const canSave = valid && (item !== null || name.trim().length > 0);

  const changeMode = (next: 'restock' | 'count') => {
    setMode(next);
    setQty(next === 'count' && item ? String(item.quantity) : '0');
  };

  const submit = async () => {
    const saved = await onSave(stockEditFor(item, mode, name, unit, qty));
    if (saved) {
      onClose();
    }
  };

  return (
    <View style={styles.body}>
      <Text style={styles.title}>{item ? item.name : 'New item'}</Text>
      {error ? <HealthNotice>{error}</HealthNotice> : null}
      {item ? (
        <StockModeControl item={item} mode={mode} onModeChange={changeMode} />
      ) : (
        <NewStockFields name={name} onNameChange={setName} onUnitChange={setUnit} unit={unit} />
      )}
      <Stepper onChange={setQty} step={stepFor(activeUnit)} value={qty} />
      {item && valid ? (
        <Text style={styles.result}>
          {item.quantity} → <Text style={styles.resultValue}>{`${after} ${item.unit}`}</Text>
        </Text>
      ) : null}
      <Button
        disabled={busy || !canSave}
        label="Save"
        loading={busy}
        onPress={() => {
          void submit();
        }}
        size="lg"
        testID="health-kitchen-save-stock"
      />
    </View>
  );
}
