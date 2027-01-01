import { formatCurrency } from '@hominem/utils';

export function formatFinanceMoney(amount: number, currencyCode: string) {
  return formatCurrency(amount, currencyCode);
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatTransactionDay(day: string) {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  if (!year || !month || !date) {
    return day;
  }
  return dayFormat.format(new Date(year, month - 1, date));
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

export function formatAccountType(accountType: string) {
  const key = accountType.trim().toLowerCase();
  const label = ACCOUNT_TYPE_LABELS[key];
  if (label) {
    return label;
  }
  const type = key.replaceAll('_', ' ');
  return type.charAt(0).toUpperCase() + type.slice(1);
}
