import { isoDay } from './ranges';

type DaySpend = { date: string; expenses: number };

type PacePoint = {
  day: number;
  /** Running total this month; null for days that haven't happened yet. */
  current: number | null;
  /** Running total last month; null past the end of a shorter month. */
  previous: number | null;
};

function runningTotals(year: number, month: number, rows: readonly DaySpend[]) {
  const spendByDay = new Map(rows.map((row) => [row.date, Math.abs(row.expenses)]));
  let total = 0;
  return Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, index) => {
    total += spendByDay.get(isoDay(new Date(year, month, index + 1))) ?? 0;
    return total;
  });
}

/** This month's spend, day by day, laid over last month's. */
export function buildSpendingPace(
  today: Date,
  current: readonly DaySpend[],
  previous: readonly DaySpend[],
) {
  const currentTotals = runningTotals(today.getFullYear(), today.getMonth(), current);
  const previousTotals = runningTotals(today.getFullYear(), today.getMonth() - 1, previous);
  const dayOfMonth = today.getDate();
  const length = Math.max(currentTotals.length, previousTotals.length);
  const points: PacePoint[] = Array.from({ length }, (_, index) => ({
    day: index + 1,
    current: index < dayOfMonth ? (currentTotals[index] ?? null) : null,
    previous: previousTotals[index] ?? null,
  }));
  return {
    points,
    spent: currentTotals[dayOfMonth - 1] ?? 0,
    // On the 31st, a 30-day month compares against its whole total.
    previousSpent: previousTotals[Math.min(dayOfMonth, previousTotals.length) - 1] ?? 0,
  };
}
