import { cleanAmount, groupAmount } from '~/lib/amount';
import { cn } from '~/lib/utils';

type AmountFieldProps = {
  /** The raw amount: digits, an optional point and an optional leading minus. */
  value: string;
  onChange: (raw: string) => void;
  ariaLabel: string;
  /** "$", "€"... shown small, beside the number. */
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

/**
 * The one number a dialog is about, set large with no box around it. Groups thousands as you
 * type and sizes to what's in it, so the symbol always sits against the digits.
 */
export function AmountField({
  value,
  onChange,
  ariaLabel,
  symbol,
  caption,
  decimals = 0,
  allowNegative = false,
  autoFocus,
  selectOnFocus,
  placeholder = '0',
  className,
}: AmountFieldProps) {
  return (
    <div className={cn('text-center', className)}>
      <div className="flex items-baseline justify-center gap-1">
        {symbol ? <span className="text-3xl text-muted-foreground">{symbol}</span> : null}
        <input
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          className="field-sizing-content max-w-[12ch] min-w-[1ch] bg-transparent text-center text-5xl font-semibold tabular-nums outline-none placeholder:text-muted-foreground/50"
          inputMode={decimals > 0 || allowNegative ? 'decimal' : 'numeric'}
          onFocus={selectOnFocus ? (event) => event.currentTarget.select() : undefined}
          onChange={(event) =>
            onChange(cleanAmount(event.target.value.replace(/,/g, ''), { decimals, allowNegative }))
          }
          placeholder={placeholder}
          style={{ letterSpacing: '-0.02em' }}
          value={groupAmount(value)}
        />
      </div>
      {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
    </div>
  );
}
