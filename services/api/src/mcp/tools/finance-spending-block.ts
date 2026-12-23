import { MAX_LIST_ROWS, type BlockDraft } from '@hominem/chat';
import type { z } from 'zod';

import { financeSpendingByCategoryOutputSchema } from '../../schemas/finance.schema';

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatDay = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

type Report = z.infer<typeof financeSpendingByCategoryOutputSchema>;

/** The transactions of one category as a list. A breakdown across categories has no card. */
export function spendingListBlock(output: unknown): BlockDraft | null {
  const report: Report = financeSpendingByCategoryOutputSchema.parse(output);
  const [first] = report.categories;
  // Truncated means a currency was cut from the total while its transactions are still listed.
  if (!first || report.transactions.length === 0 || report.truncated) {
    return null;
  }

  const totalRows = report.categories.reduce((sum, row) => sum + row.transactionCount, 0);
  // Amounts in different currencies never add up, so those show no total.
  const total =
    report.categories.length === 1
      ? { kind: 'money' as const, amount: first.spent, currency: first.currencyCode }
      : undefined;
  const count = `${totalRows} ${totalRows === 1 ? 'transaction' : 'transactions'}`;

  return {
    type: 'list',
    version: 1,
    fallback: total
      ? `${first.categoryName}: ${total.amount.toFixed(2)} ${total.currency} across ${count}.`
      : `${first.categoryName}: ${count}.`,
    data: {
      title: first.categoryName,
      subtitle: `${formatDay(report.from)} – ${formatDay(report.to)}`,
      total,
      rows: report.transactions.slice(0, MAX_LIST_ROWS).map((row) => ({
        id: row.id,
        title: row.name,
        date: row.postedOn,
        value: { kind: 'money', amount: row.spent, currency: row.currencyCode },
      })),
      totalRows,
    },
  };
}
