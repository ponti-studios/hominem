import { formatCurrency } from '@hominem/utils';

export function formatFinanceMoney(amount: number, currencyCode: string) {
  return formatCurrency(amount, currencyCode);
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const shortDayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });
const weekdayFormat = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  weekday: 'short',
});

/** A posted day as that calendar day in local time, for a date picker. */
export function dayToDate(day: string) {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  return year && month && date ? new Date(year, month - 1, date) : null;
}

/** The local calendar day as `YYYY-MM-DD`; `toISOString` would give tomorrow in the evening. */
export function dateToDay(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function formatTransactionDay(day: string) {
  const date = dayToDate(day);
  return date ? dayFormat.format(date) : day;
}

/** "Dec 3", with the year only when it is another one. */
export function formatShortDay(day: string, now = new Date()) {
  const date = dayToDate(day);
  if (!date) {
    return day;
  }
  return (date.getFullYear() === now.getFullYear() ? shortDayFormat : dayFormat).format(date);
}

/** Names a day in the list: today, yesterday, or the date with its weekday. */
export function formatDayHeading(day: string, now = new Date()) {
  const date = dayToDate(day);
  if (!date) {
    return day;
  }
  const daysAgo = (days: number) =>
    dateToDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  if (dateToDay(date) === daysAgo(0)) {
    return 'Today';
  }
  if (dateToDay(date) === daysAgo(1)) {
    return 'Yesterday';
  }
  return date.getFullYear() === now.getFullYear()
    ? weekdayFormat.format(date)
    : dayFormat.format(date);
}

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  brokerage: 'Investments',
  cash: 'Cash',
  checking: 'Checking',
  credit: 'Credit card',
  credit_card: 'Credit card',
  depository: 'Checking',
  investment: 'Investments',
  liability: 'Loan',
  loan: 'Loan',
  savings: 'Savings',
};

/** The types the API accepts for a new account. */
export const ACCOUNT_TYPES = [
  'checking',
  'savings',
  'credit_card',
  'cash',
  'investment',
  'retirement',
  'loan',
  'other',
] as const;

export function formatAccountType(accountType: string) {
  const key = accountType.trim().toLowerCase();
  const label = ACCOUNT_TYPE_LABELS[key];
  if (label) {
    return label;
  }
  const type = key.replaceAll('_', ' ');
  return type.charAt(0).toUpperCase() + type.slice(1);
}

const CURRENCIES: Record<string, string> = {
  AED: 'UAE dirham',
  AUD: 'Australian dollar',
  BRL: 'Brazilian real',
  CAD: 'Canadian dollar',
  CHF: 'Swiss franc',
  CNY: 'Chinese yuan',
  CZK: 'Czech koruna',
  DKK: 'Danish krone',
  EUR: 'Euro',
  GBP: 'British pound',
  HKD: 'Hong Kong dollar',
  HUF: 'Hungarian forint',
  IDR: 'Indonesian rupiah',
  ILS: 'Israeli shekel',
  INR: 'Indian rupee',
  JPY: 'Japanese yen',
  KRW: 'South Korean won',
  MXN: 'Mexican peso',
  MYR: 'Malaysian ringgit',
  NOK: 'Norwegian krone',
  NZD: 'New Zealand dollar',
  PHP: 'Philippine peso',
  PLN: 'Polish zloty',
  RON: 'Romanian leu',
  SEK: 'Swedish krona',
  SGD: 'Singapore dollar',
  THB: 'Thai baht',
  TRY: 'Turkish lira',
  USD: 'US dollar',
  ZAR: 'South African rand',
};

/** Currencies to pick from, with the given ones first even when they are not common. */
export const currencyOptions = (first: readonly string[]) =>
  [...new Set([...first, ...Object.keys(CURRENCIES)])].map((code) => ({
    id: code,
    name: CURRENCIES[code] ? `${code} · ${CURRENCIES[code]}` : code,
  }));
