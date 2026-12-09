const WEEKS_PER_MONTH = 365.25 / 12 / 7;
const DAYS_PER_MONTH = 365.25 / 12;

/** The bar's full width, in months. */
export const RUNWAY_SCALE_MONTHS = 24;
/** Below this the number turns red, below the second it turns amber. */
export const RUNWAY_DANGER_MONTHS = 6;
export const RUNWAY_WARNING_MONTHS = 12;

export function monthlyBurn(weeklyBurn: number): number {
  return weeklyBurn * WEEKS_PER_MONTH;
}

/** Months until the cash is gone. `null` means there's cash and nothing is draining it. */
export function runwayMonths(cash: number, monthlyBurnAmount: number): number | null {
  if (cash <= 0) return 0;
  if (monthlyBurnAmount <= 0) return null;
  return cash / monthlyBurnAmount;
}

/** What a purchase does to the answer. A blank, negative or junk amount changes nothing. */
export function monthsAfterSpending(
  cash: number,
  monthlyBurnAmount: number,
  spend: number,
): number | null {
  const amount = Number.isFinite(spend) && spend > 0 ? spend : 0;
  return runwayMonths(cash - amount, monthlyBurnAmount);
}

export type RunwayTone = 'ok' | 'warning' | 'danger';

export function runwayTone(months: number | null): RunwayTone {
  if (months === null) return 'ok';
  if (months < RUNWAY_DANGER_MONTHS) return 'danger';
  if (months < RUNWAY_WARNING_MONTHS) return 'warning';
  return 'ok';
}

/** The big number: whole months, "<1" under one, "99+" past two digits. */
export function monthsLabel(months: number | null): string {
  if (months === null) return '∞';
  if (months > 0 && months < 1) return '<1';
  if (months >= 99.5) return '99+';
  return String(Math.round(months));
}

/** "Feb 2028": when the cash runs out, counted from the day the balances are as of. */
export function runOutLabel(asOfDate: string, months: number | null): string | null {
  if (months === null || months >= 99.5) return null;
  const [year, month, day] = asOfDate.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + Math.round(months * DAYS_PER_MONTH));
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/** "−3" or "−0.4": months lost to a purchase. `null` when it changes nothing worth showing. */
export function lostMonthsLabel(before: number | null, after: number | null): string | null {
  if (before === null || after === null) return null;
  const lost = before - after;
  if (lost < 0.05) return null;
  return `−${lost >= 1 ? Math.round(lost) : lost.toFixed(1)}`;
}
