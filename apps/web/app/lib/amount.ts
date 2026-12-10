type AmountOptions = {
  /** Digits allowed after the point. 0 means whole numbers only. */
  decimals?: number;
  allowNegative?: boolean;
};

/**
 * Keeps what a money field can hold: digits, at most one point with `decimals` places after it,
 * and a leading minus when negatives are allowed. Anything else a person types or pastes is dropped.
 */
export function cleanAmount(
  input: string,
  { decimals = 0, allowNegative = false }: AmountOptions = {},
) {
  const negative = allowNegative && input.trimStart().startsWith('-');
  const [whole = '', ...rest] = input.replace(/[^\d.]/g, '').split('.');
  const digits = whole.replace(/^0+(?=\d)/, '');
  const fraction = decimals > 0 ? rest.join('').slice(0, decimals) : '';
  const hasPoint = decimals > 0 && rest.length > 0;
  return `${negative ? '-' : ''}${digits}${hasPoint ? '.' : ''}${fraction}`;
}

/** "-22019.5" -> "-22,019.5". Groups the whole part and leaves whatever decimals were typed. */
export function groupAmount(raw: string) {
  const negative = raw.startsWith('-');
  const [whole = '', fraction] = raw.replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const point = fraction === undefined ? '' : `.${fraction}`;
  return `${negative ? '-' : ''}${grouped}${point}`;
}
