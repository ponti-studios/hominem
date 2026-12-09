import { formatCurrency as formatMoney } from '@hominem/utils';

/**
 * Money in finance screens always names its currency. The shared formatter assumes US
 * dollars when it isn't told, which printed pounds as dollars.
 */
export function formatCurrency(amount: number, currency: string) {
  return formatMoney(amount, currency);
}

/** "$" for USD, "€" for EUR. Empty when there's no currency yet. */
export function currencySymbol(currency: string | null) {
  if (!currency) return '';
  const part = new Intl.NumberFormat('en-US', { style: 'currency', currency })
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part?.value ?? '';
}

/** Money to the cent, for places where the cents are the point (a gap to the bank). */
export function formatExactCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
}
