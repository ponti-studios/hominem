import { formatCurrency as formatMoney } from '@hominem/utils';

/**
 * Money in finance screens always names its currency. The shared formatter assumes US
 * dollars when it isn't told, which printed pounds as dollars.
 */
export function formatCurrency(amount: number, currency: string) {
  return formatMoney(amount, currency);
}
