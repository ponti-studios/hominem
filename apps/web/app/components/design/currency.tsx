import { cn } from '~/lib/utils';

type CurrencyProps = {
  amount: number;
  currencyCode: string;
  className?: string;
};

// Intl.NumberFormat construction is expensive and Currency renders per ledger
// row, so hold one formatter per currency code at module scope.
const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(currencyCode: string) {
  let formatter = formatters.get(currencyCode);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
    });
    formatters.set(currencyCode, formatter);
  }
  return formatter;
}

export function Currency({ amount, currencyCode, className }: CurrencyProps) {
  return (
    <span className={cn('whitespace-nowrap tabular-nums', className)} dir="ltr">
      {formatterFor(currencyCode).format(amount)}
    </span>
  );
}
