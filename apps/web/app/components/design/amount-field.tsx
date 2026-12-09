import { cn } from '~/lib/utils';

import { AmountInput } from './amount-input';

type AmountFieldProps = {
  /** The raw amount: digits, an optional point and an optional leading minus. */
  value: string;
  onChange: (raw: string) => void;
  ariaLabel: string;
  /** "$", "€"... drawn at the size of the digits. */
  symbol?: string;
  /** A word under the number, like "spend". */
  caption?: string;
  decimals?: number;
  allowNegative?: boolean;
  autoFocus?: boolean;
  /** Highlight the starting value on focus so typing replaces it. */
  selectOnFocus?: boolean;
  placeholder?: string;
  className?: string;
};

/** The one number a dialog is about, set large with no box around it and a caption under it. */
export function AmountField({ caption, className, ...input }: AmountFieldProps) {
  return (
    <div className={cn('text-center', className)}>
      <AmountInput {...input} />
      {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
    </div>
  );
}
