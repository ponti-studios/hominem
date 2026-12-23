import { MAX_CHART_POINTS, MAX_LIST_ROWS, type BlockDraft } from '@hominem/chat';
import type { z } from 'zod';

import { financeSpendingByCategoryOutputSchema } from '../../schemas/finance.schema';

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayAndYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
const format = (formatter: Intl.DateTimeFormat, date: string) =>
  formatter.format(new Date(`${date}T00:00:00Z`));

type Report = z.infer<typeof financeSpendingByCategoryOutputSchema>;

/** One category is its transactions as a list; a breakdown across categories is a bar chart. */
export function spendingBlock(output: unknown): BlockDraft | null {
  const report: Report = financeSpendingByCategoryOutputSchema.parse(output);
  return report.transactions.length > 0 ? transactionList(report) : categoryChart(report);
}

// A range into another year says so, or thirteen months reads like one.
function period({ from, to }: Report): string {
  const formatter = from.slice(0, 4) === to.slice(0, 4) ? day : dayAndYear;
  return `${format(formatter, from)} – ${format(formatter, to)}`;
}
const cents = (amount: number) => Math.round(amount * 100);

function categoryChart({ total, currencyCode, ...report }: Report): BlockDraft | null {
  // Currencies never share an axis, and a single bar compares nothing.
  if (total === null || currencyCode === null || report.categories.length < 2) {
    return null;
  }
  const fits = !report.truncated && report.categories.length <= MAX_CHART_POINTS;
  const named = fits ? report.categories : report.categories.slice(0, MAX_CHART_POINTS - 1);
  const points = named.map((row) => ({ x: row.categoryName, y: row.spent }));
  if (!fits) {
    const shown = named.reduce((sum, row) => sum + cents(row.spent), 0);
    points.push({ x: 'Other', y: (cents(total) - shown) / 100 });
  }
  const bars = points.map((point) => `${point.x} ${point.y.toFixed(2)} ${currencyCode}`);
  const subtitle = period({ total, currencyCode, ...report });

  return {
    type: 'chart',
    version: 1,
    // Apps that can't draw charts show this, so it carries every bar.
    fallback: `Spending by category, ${subtitle}: ${bars.join(', ')}.`,
    data: {
      title: 'Spending by category',
      subtitle,
      total: { kind: 'money', amount: total, currency: currencyCode },
      mark: 'bar',
      unit: { kind: 'money', currency: currencyCode },
      series: [{ name: 'Spent', points }],
    },
  };
}

function transactionList(report: Report): BlockDraft | null {
  const [first] = report.categories;
  // Truncated means a currency was cut from the total while its transactions are still listed.
  if (!first || report.truncated) {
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
      subtitle: period(report),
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
