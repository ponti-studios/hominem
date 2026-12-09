import { eachDayOfInterval, endOfMonth, format, startOfMonth, subMonths } from 'date-fns';

type DaySpend = { date: string; expenses: number };

type PacePoint = {
  day: number;
  /** Running total this month; null for days that haven't happened yet. */
  current: number | null;
  /** Running total last month; null past the end of a shorter month. */
  previous: number | null;
};

function runningTotals(month: Date, rows: DaySpend[]) {
  const spendByDay = new Map(rows.map((row) => [row.date, Math.abs(row.expenses)]));
  let total = 0;
  return eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) }).map((day) => {
    total += spendByDay.get(format(day, 'yyyy-MM-dd')) ?? 0;
    return total;
  });
}

/** This month's spend, day by day, laid over last month's. */
export function buildSpendingPace(today: Date, current: DaySpend[], previous: DaySpend[]) {
  const currentTotals = runningTotals(today, current);
  const previousTotals = runningTotals(subMonths(today, 1), previous);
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

const ACCOUNT_GROUPS = [
  { label: 'Cash', types: ['cash', 'checking', 'savings', 'depository'] },
  { label: 'Credit cards', types: ['credit', 'credit_card'] },
  { label: 'Investments', types: ['investment', 'retirement', 'brokerage'] },
  { label: 'Loans', types: ['loan'] },
] as const;

type BalanceAccount = {
  accountType: string;
  currencyCode: string;
  balanceCents: number;
};

/**
 * One total per currency; amounts in different currencies never add up. The currency with the
 * most accounts comes first.
 */
export function totalsByCurrency(accounts: BalanceAccount[]) {
  const totals = new Map<string, { cents: number; count: number }>();
  for (const account of accounts) {
    const total = totals.get(account.currencyCode) ?? { cents: 0, count: 0 };
    totals.set(account.currencyCode, {
      cents: total.cents + account.balanceCents,
      count: total.count + 1,
    });
  }
  return [...totals]
    .sort(([, left], [, right]) => right.count - left.count)
    .map(([currencyCode, { cents }]) => ({ currencyCode, cents }));
}

export function groupAccounts<T extends BalanceAccount>(accounts: T[]) {
  const labelFor = (type: string) =>
    ACCOUNT_GROUPS.find((group) => group.types.some((known) => known === type.toLowerCase()))
      ?.label ?? 'Other';
  return [...ACCOUNT_GROUPS.map((group) => group.label), 'Other' as const].flatMap((label) => {
    const members = accounts.filter((account) => labelFor(account.accountType) === label);
    return members.length > 0
      ? [{ label, accounts: members, totals: totalsByCurrency(members) }]
      : [];
  });
}

/** Splits an already date-sorted list into runs that share a day. */
export function groupByDay<T extends { postedOn: string }>(rows: T[]) {
  const groups: { date: string; rows: T[] }[] = [];
  for (const row of rows) {
    const date = row.postedOn.slice(0, 10);
    const last = groups.at(-1);
    if (last?.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  return groups;
}

// Pinned to en-US and UTC so the server and the browser print the same day.
const dayHeading = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatDayHeading(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? date : dayHeading.format(day);
}
