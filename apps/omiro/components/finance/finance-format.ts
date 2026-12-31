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

export function formatAccountType(accountType: string) {
  return accountType.replaceAll('_', ' ');
}
