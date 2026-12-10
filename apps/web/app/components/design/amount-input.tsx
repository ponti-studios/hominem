import { cleanAmount, groupAmount } from '~/lib/amount';
import { cn } from '~/lib/utils';

type AmountInputProps = {
  /** The raw amount: digits, an optional point and an optional leading minus. */
  value: string;
  onChange: (raw: string) => void;
  ariaLabel: string;
  /** "$", "€"... drawn at exactly the size of the digits, never its own. */
  symbol?: string;
  decimals?: number;
  allowNegative?: boolean;
  autoFocus?: boolean;
  /** Highlight the starting value on focus so typing replaces it. */
  selectOnFocus?: boolean;
  placeholder?: string;
  className?: string;
};

/**
 * A currency symbol and a number you type into, as one thing. The size and weight are set once,
 * on the wrapper, and both parts inherit them, so the symbol can't be a different size from the
 * digits. The symbol only differs in color. Groups thousands as you type and sizes to what's in
 * it, so the symbol always sits against the digits.
 */
export function AmountInput({
  value,
  onChange,
  ariaLabel,
  symbol,
  decimals = 0,
  allowNegative = false,
  autoFocus,
  selectOnFocus,
  placeholder = '0',
  className,
}: AmountInputProps) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-center text-5xl font-semibold tabular-nums',
        className,
      )}
      style={{ letterSpacing: '-0.02em' }}
    >
      {symbol ? (
        <span aria-hidden className="text-muted-foreground">
          {symbol}
        </span>
      ) : null}
      <input
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        data-keep-font-size
        className="field-sizing-content max-w-[12ch] min-w-[1ch] bg-transparent text-center [font-family:inherit] [font-size:inherit] [font-weight:inherit] [letter-spacing:inherit] outline-none placeholder:text-muted-foreground/50"
        inputMode={decimals > 0 || allowNegative ? 'decimal' : 'numeric'}
        onChange={(event) =>
          onChange(cleanAmount(event.target.value.replace(/,/g, ''), { decimals, allowNegative }))
        }
        onFocus={selectOnFocus ? (event) => event.currentTarget.select() : undefined}
        placeholder={placeholder}
        value={groupAmount(value)}
      />
    </div>
  );
}
