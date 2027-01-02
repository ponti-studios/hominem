export type PlanRepeat = 'once' | 'weekly' | 'biweekly' | 'monthly';

/**
 * One planned transaction, once or repeating from `date`. Signed like a real one: negative is
 * money out.
 */
export type PlanItem = {
  id: string;
  name: string;
  amount: number;
  date: string;
  repeat: PlanRepeat;
};

/** Three months: as far ahead as a plan for the coming weeks needs to look. */
const PLAN_DAYS = 90;

const DAY_MS = 86_400_000;

function utcDay(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/** Whole days from `from` to `date`; negative when `date` is earlier. */
export function dayIndex(from: string, date: string): number {
  return Math.round((utcDay(date) - utcDay(from)) / DAY_MS);
}

export function addDays(from: string, days: number): string {
  return new Date(utcDay(from) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` (0 = today) on which the item lands, within the window. */
export function occurrenceDays(item: PlanItem, from: string, days: number): number[] {
  const first = dayIndex(from, item.date);
  if (item.repeat === 'once') return first >= 0 && first <= days ? [first] : [];
  if (item.repeat === 'monthly') {
    const [year = 1970, month = 1, day = 1] = item.date.split('-').map(Number);
    const out: number[] = [];
    for (let step = 0; ; step++) {
      const target = month - 1 + step;
      const lastDay = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
      const index = Math.round(
        (Date.UTC(year, target, Math.min(day, lastDay)) - utcDay(from)) / DAY_MS,
      );
      if (index > days) return out;
      if (index >= 0) out.push(index);
    }
  }
  const every = item.repeat === 'weekly' ? 7 : 14;
  const out: number[] = [];
  for (let index = first; index <= days; index += every) {
    if (index >= 0) out.push(index);
  }
  return out;
}

/**
 * Cash on each day from `from`: today's cash, stepping by each planned item on the days it lands.
 * Nothing is averaged: what isn't in `items` doesn't move the line.
 */
export function projectCash({
  cash,
  items,
  from,
  days = PLAN_DAYS,
}: {
  cash: number;
  items: readonly PlanItem[];
  from: string;
  days?: number;
}): number[] {
  const change = Array.from({ length: days + 1 }, () => 0);
  for (const item of items) {
    for (const day of occurrenceDays(item, from, days))
      change[day] = (change[day] ?? 0) + item.amount;
  }
  let running = cash;
  return change.map((step) => (running += step));
}

export type LowPoint = { amount: number; day: number; date: string };

/** The day cash is lowest (the first such day on a tie), and how low it gets. */
export function lowestPoint(points: readonly number[], from: string): LowPoint {
  let day = 0;
  points.forEach((point, index) => {
    if (point < (points[day] ?? Number.POSITIVE_INFINITY)) day = index;
  });
  return { amount: points[day] ?? 0, day, date: addDays(from, day) };
}

/** Below zero is trouble; below what she wants to keep is a warning. */
export function lowTone(low: LowPoint, reserve: number): 'ok' | 'warning' | 'danger' {
  if (low.amount < 0) return 'danger';
  return reserve > 0 && low.amount < reserve ? 'warning' : 'ok';
}

/** First of next month: where a monthly paycheck most likely lands. */
function firstOfNextMonth(today: string): string {
  const [year = 1970, month = 1] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/** Your usual income and spending start as two repeating rows, so every dollar on the line is a
 * row you can see, edit or split. The first edit makes the list yours. */
export function starterPlan(
  today: string,
  income: number | null,
  expenses: number | null,
): PlanItem[] {
  if (!today) return [];
  const items: PlanItem[] = [];
  if (income !== null && income > 0) {
    items.push({
      id: 'plan-income',
      name: 'Income',
      amount: income,
      date: firstOfNextMonth(today),
      repeat: 'monthly',
    });
  }
  if (expenses !== null && expenses > 0) {
    items.push({
      id: 'plan-spending',
      name: 'Spending',
      amount: -Math.round(((expenses * 12) / 52) * 100) / 100,
      date: today,
      repeat: 'weekly',
    });
  }
  return items;
}
