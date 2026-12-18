export function truthy(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0 || value === '')
    return false;
  if (Number.isNaN(value)) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

export function or<A, B>(a: A, b: B): A | B {
  return truthy(a) ? a : b;
}

export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((item, i) => jsonEqual(item, other[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every((k) => Object.hasOwn(b, k) && jsonEqual((a as any)[k], (b as any)[k]))
  );
}

export function has(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj) && Object.hasOwn(obj, key);
}

const DIGIT = /\p{Nd}/u;
const ALL_DIGITS = /^\p{Nd}+$/u;
const ALL_NUMERIC = /^\p{N}+$/u;

export function isDigits(text: string): boolean {
  return ALL_DIGITS.test(text);
}

export function isNumeric(text: string): boolean {
  return ALL_NUMERIC.test(text);
}

export function isAscii(text: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7f]*$/.test(text);
}

export function toAsciiDigits(text: string): string {
  let out = '';
  for (const char of text) {
    if (char >= '0' && char <= '9') {
      out += char;
    } else if (DIGIT.test(char)) {
      const cp = char.codePointAt(0)!;
      let start = cp;
      while (DIGIT.test(String.fromCodePoint(start - 1))) start--;
      out += String((cp - start) % 10);
    } else {
      out += char;
    }
  }
  return out;
}

export function pyInt(text: string): number {
  const trimmed = text.trim();
  if (!isDigits(trimmed.replace(/^[+-]/, '')))
    throw new SyntaxError(`invalid literal for int(): '${text}'`);
  return Number.parseInt(toAsciiDigits(trimmed), 10);
}
