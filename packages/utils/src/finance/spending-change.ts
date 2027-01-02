import { addDays } from './plan';
import type { GroupBy } from './ranges';

type Bucket = { date: string; expenses: number };

/** First and last day of a bucket, and where the next one starts. Weeks start on a Monday. */
function bucketBounds(date: string, groupBy: GroupBy) {
  if (groupBy === 'month') {
    const [year = 1970, month = 1] = date.split('-').map(Number);
    const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    return { start: `${date}-01`, end: addDays(next, -1), next };
  }
  const next = addDays(date, groupBy === 'week' ? 7 : 1);
  return { start: date, end: addDays(next, -1), next };
}

/**
 * The biggest move in spending between two neighbouring buckets. Buckets the range or today cuts
 * short are left out, because half a month always looks like a fall. Days are YYYY-MM-DD.
 */
export function findLargestCompleteSpendingChange<T extends Bucket>({
  data,
  from,
  to,
  groupBy,
  today,
}: {
  data: readonly T[];
  from?: string | undefined;
  to?: string | undefined;
  groupBy: GroupBy;
  today: string;
}) {
  const complete = data
    .map((item) => ({ item, ...bucketBounds(item.date, groupBy) }))
    .filter(({ start, end }) => end < today && (!from || start >= from) && (!to || end <= to))
    .sort((a, b) => a.start.localeCompare(b.start));

  let largest: { previous: T; current: T; delta: number } | null = null;
  for (const [index, current] of complete.entries()) {
    const previous = complete[index - 1];
    if (!previous || previous.next !== current.start) continue;
    const delta = current.item.expenses - previous.item.expenses;
    if (!largest || Math.abs(delta) > Math.abs(largest.delta)) {
      largest = { previous: previous.item, current: current.item, delta };
    }
  }
  return largest;
}
