import { addDays, type GroupBy } from '@hominem/utils/finance';

import type { SeriesPoint } from '~/services/finance/insights-schema';

/** The bucket a day falls in, named as the API names it. Weeks start on a Monday. */
function bucketOf(day: string, groupBy: GroupBy) {
  if (groupBy === 'month') {
    return day.slice(0, 7);
  }
  if (groupBy === 'day') {
    return day;
  }
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * One point for every bucket between two days. The API leaves out buckets with no transactions,
 * which would squeeze a quiet week out of the chart and push the average up.
 */
export function fillBuckets(
  data: readonly SeriesPoint[],
  { from, groupBy, to }: { from: string; groupBy: GroupBy; to: string },
) {
  const byDate = new Map(data.map((point) => [point.date, point]));
  const points: { date: string; income: number; spent: number }[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const date = bucketOf(day, groupBy);
    if (points.at(-1)?.date !== date) {
      const point = byDate.get(date);
      points.push({ date, income: point?.income ?? 0, spent: Math.abs(point?.expenses ?? 0) });
    }
  }
  return points;
}

export function totals(points: readonly { income: number; spent: number }[]) {
  const income = points.reduce((sum, point) => sum + point.income, 0);
  const spent = points.reduce((sum, point) => sum + point.spent, 0);
  return { income, net: income - spent, spent };
}
