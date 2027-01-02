import type { BudgetList } from '~/services/finance/insights-schema';

import { formatFinanceMoney } from '../finance-format';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** "Dec 30" from YYYY-MM-DD. */
export function shortDay(day: string) {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : dayFormat.format(date);
}

/** Midnight on that day where the reader is, for the system's date pickers. */
export function localDay(day: string) {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

/** "$" for USD. Read off a formatted amount because Hermes has no `formatToParts` for numbers. */
export const currencySymbol = (currency: string) =>
  formatFinanceMoney(0, currency).replace(/[\d.,\s]/g, '');

/** A typed amount in either decimal style ("1,234.56" or "1234,56"), or null when it isn't one. */
export function parseAmount(text: string) {
  const plain = text
    .replace(/\s/g, '')
    .replace(/,(?=\d{3}(?:\D|$))/g, '')
    .replace(',', '.');
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(plain)) {
    return null;
  }
  return Math.round(Number(plain) * 100) / 100;
}

type Cadence = BudgetList['budgets'][number]['cadence'];

const CADENCE_LABELS: Record<Cadence, string> = {
  annual: 'year',
  monthly: 'month',
  quarterly: 'quarter',
  weekly: 'week',
};

interface BudgetMeter {
  cadence: string;
  fraction: number;
  id: string;
  name: string;
  remaining: number;
  spent: number;
  uncounted: number;
}

/** The budgets that have spending worked out, fullest first. */
export function budgetMeters({ budgets, primaryCurrency }: BudgetList): BudgetMeter[] {
  if (!primaryCurrency) {
    return [];
  }
  return budgets
    .flatMap((budget) => {
      const { availableCents, remainingCents, spentCents } = budget;
      // A tag's budget sits inside its category's, so only categories get a bar.
      if (
        budget.tagId !== null ||
        availableCents === undefined ||
        remainingCents === undefined ||
        spentCents === undefined
      ) {
        return [];
      }
      return [
        {
          cadence: CADENCE_LABELS[budget.cadence],
          fraction: usedFraction(spentCents, availableCents),
          id: budget.id,
          name: budget.categoryName,
          remaining: remainingCents / 100,
          spent: spentCents / 100,
          uncounted: budget.uncountedForeignTransactionCount ?? 0,
        },
      ];
    })
    .sort((a, b) => b.fraction - a.fraction);
}

/** How much of a limit is gone. Any spending against nothing is all of it. */
export function usedFraction(spent: number, limit: number) {
  if (limit > 0) {
    return spent / limit;
  }
  return spent > 0 ? 1 : 0;
}

export const remainingLabel = (remaining: number, currency: string) =>
  `${formatFinanceMoney(Math.abs(remaining), currency)} ${remaining < 0 ? 'over' : 'left'}`;
