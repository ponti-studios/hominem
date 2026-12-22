import type { BlockValue } from '@hominem/chat';
import { formatCurrency } from '@hominem/utils';

export function formatBlockValue(value: BlockValue): string {
  return value.kind === 'money' ? formatCurrency(value.amount, value.currency) : value.text;
}

const dayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

/** Reads `YYYY-MM-DD` as a local day; `new Date(string)` would read it as UTC and show the day before. */
export function formatBlockDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return dayFormat.format(new Date(year, month - 1, date));
}
