import type { BlockDraft } from '@hominem/chat';
import type { z } from 'zod';

import { financeMonthlyStatsOutputSchema } from '../../schemas/finance.schema';

const monthName = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** A month as its headline figures. A month with mixed currencies or nothing in it has none. */
export function monthlyStatsBlock(output: unknown): BlockDraft | null {
  const stats: z.infer<typeof financeMonthlyStatsOutputSchema> =
    financeMonthlyStatsOutputSchema.parse(output);
  const { income, expenses, net, transactionCount } = stats;
  const currency = stats.currencyBreakdown[0]?.currencyCode;
  if (
    stats.currencyBreakdown.length !== 1 ||
    !currency ||
    income === null ||
    expenses === null ||
    net === null
  ) {
    return null;
  }

  const title = monthName.format(new Date(`${stats.month}-01T00:00:00Z`));
  const figures = [
    { label: 'Income', amount: income },
    { label: 'Spent', amount: expenses },
    { label: 'Net', amount: net },
  ];
  const listed = figures.map((fact) => `${fact.label} ${fact.amount.toFixed(2)} ${currency}`);

  return {
    type: 'stats',
    version: 1,
    fallback: `${title}: ${listed.join(', ')}.`,
    data: {
      title,
      subtitle: `${transactionCount} ${transactionCount === 1 ? 'transaction' : 'transactions'}`,
      facts: figures.map(({ label, amount }) => ({
        label,
        value: { kind: 'money', amount, currency },
      })),
    },
  };
}
