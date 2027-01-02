import type { BlockValue, ChartUnit } from '@hominem/chat';
import { formatCurrency } from '@hominem/utils';

export function formatBlockValue(value: BlockValue): string {
  return value.kind === 'money' ? formatCurrency(value.amount, value.currency) : value.text;
}

/** A number, perhaps with a short unit, takes the numeric face. Words, names and dates do not. */
export function isFigure(value: BlockValue): boolean {
  return value.kind === 'money' || /^[^\p{L}]*\d[^\p{L}]*\p{L}{0,4}$/u.test(value.text);
}

const pointFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function formatPoint(value: number, unit: ChartUnit): string {
  if (unit.kind === 'money') {
    return formatCurrency(value, unit.currency);
  }
  const amount = pointFormat.format(value);
  return unit.suffix ? `${amount} ${unit.suffix}` : amount;
}

const dayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

/** Reads `YYYY-MM-DD` as a local day; `new Date(string)` would read it as UTC and show the day before. */
export function formatBlockDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return dayFormat.format(new Date(year, month - 1, date));
}
