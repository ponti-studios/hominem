// The kitchen's rules as plain functions: no database, so they can be tested directly.
import { isObject } from '@hominem/utils';

import { ValidationError } from '../../errors';
import { KITCHEN_UNITS, type KitchenUnit } from './health.contracts';

const MAX_QUANTITY = 1_000_000_000;

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function toKitchenUnit(value: string): KitchenUnit {
  const unit = KITCHEN_UNITS.find((candidate) => candidate === value);
  if (!unit) throw new ValidationError(`Invalid kitchen unit: ${value}`);
  return unit;
}

export function stockAmount(value: number, unit: string, allowZero: boolean): number {
  const ok =
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_QUANTITY &&
    (allowZero || value > 0) &&
    (unit === 'packs' ? round3(value) === value : Number.isInteger(value));
  if (!ok) {
    throw new ValidationError(
      'Use whole grams, millilitres or counts, or up to three decimal places for packs.',
    );
  }
  return value;
}

/** The new quantity after adding to stock (`restock`) or recounting it (`count`). */
export function nextQuantity(kind: 'restock' | 'count', current: number, amount: number): number {
  const next = round3(kind === 'restock' ? current + amount : amount);
  if (next > MAX_QUANTITY) throw new ValidationError('Quantity is too large.');
  return next;
}

export function parseItemId(value: string): string {
  if (!/^\d{1,9}$/.test(value)) throw new ValidationError('Choose a valid stock item.');
  return value;
}

export function requireName(value: string): string {
  const name = value.trim();
  if (name.length < 1 || name.length > 100) {
    throw new ValidationError('Enter a name between 1 and 100 characters.');
  }
  return name;
}

export const nameKey = (name: string) => name.toLowerCase().replace(/\s+/g, ' ');

/** A key-order-independent form of a request, to tell a retry from a different edit. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function describeIngredients(
  entries: { amount: string | number | null; unit: string | null; itemName: string }[],
): string {
  return entries
    .map((entry) =>
      [entry.amount === null ? '' : String(Number(entry.amount)), entry.unit, entry.itemName]
        .filter(Boolean)
        .join(' '),
    )
    .join(', ');
}

/** How much of each stock item an undone meal gives back. */
export function amountsToRestore(
  entries: { stockId: string | null; amount: string | number | null }[],
): Map<string, number> {
  const restore = new Map<string, number>();
  for (const { stockId, amount } of entries) {
    if (stockId !== null && amount !== null) {
      restore.set(stockId, (restore.get(stockId) ?? 0) + Number(amount));
    }
  }
  return restore;
}
