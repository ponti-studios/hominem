import type { FinanceOption, FinanceTransaction } from '~/services/finance/finance-schema';

export function transactionTitle(
  transaction: Pick<FinanceTransaction, 'description' | 'merchantName'>,
) {
  return transaction.description?.trim() || transaction.merchantName?.trim() || 'Transaction';
}

export type TransactionListItem =
  | { kind: 'day'; day: string }
  | { kind: 'row'; first: boolean; last: boolean; transaction: FinanceTransaction };

/** Flattens transactions into list rows, one group per day, or a single group. */
export function toListItems(transactions: readonly FinanceTransaction[], byDay: boolean) {
  const dayOf = (transaction: FinanceTransaction | undefined) =>
    byDay ? transaction?.postedOn.slice(0, 10) : transaction && '';
  return transactions.flatMap<TransactionListItem>((transaction, index) => {
    const day = dayOf(transaction);
    const first = day !== dayOf(transactions[index - 1]);
    const last = day !== dayOf(transactions[index + 1]);
    return [
      ...(first && day ? [{ kind: 'day' as const, day }] : []),
      { kind: 'row' as const, first, last, transaction },
    ];
  });
}

/** Card readers and punctuation off, the way the API compares merchants. */
function merchantKey(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/^(?:sq|tst)\s*\*\s*/, '')
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The category this merchant was last given, when every transaction agrees on one. */
export function suggestCategory(
  transactions: readonly FinanceTransaction[],
  rules: readonly { category: string; merchant: string }[],
  categories: readonly FinanceOption[],
) {
  const byMerchant = new Map(
    rules.map((rule) => [merchantKey(rule.merchant), rule.category.toLowerCase()]),
  );
  const suggested = new Set(
    transactions.map((transaction) =>
      byMerchant.get(merchantKey(transaction.merchantName || transaction.description || '')),
    ),
  );
  const [name] = suggested;
  if (suggested.size !== 1 || !name) {
    return undefined;
  }
  return categories.find((category) => category.name.toLowerCase() === name);
}

const isUncategorized = (name: string | null) =>
  !name || name.trim().toLowerCase() === 'uncategorized';

export const categoryLabel = (name: string | null) =>
  name && !isUncategorized(name) ? name : 'Uncategorized';

/** Uncategorized is where the API puts everything without a category, so it cannot be changed. */
export const isFixedCategory = (name: string) => isUncategorized(name);

/** Categories sharing a name. The most used one stays, so the fewest transactions move. */
export function duplicateCategories<T extends { name: string; transactionCount: number }>(
  categories: readonly T[],
) {
  const byName = new Map<string, T[]>();
  for (const category of categories) {
    const key = category.name.trim().toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), category]);
  }
  return [...byName.values()].flatMap((group) => {
    const [keep, ...extras] = group.toSorted((a, b) => b.transactionCount - a.transactionCount);
    return keep && extras.length > 0 && !isFixedCategory(keep.name) ? [{ keep, extras }] : [];
  });
}

/**
 * Reads an amount typed with any symbol, grouping or decimal comma. Returns null when it is not a
 * number.
 */
export function parseAmount(typed: string) {
  const negative = /^\s*[-−(]/.test(typed);
  let digits = typed.replaceAll(/[^\d.,]/g, '');
  const comma = digits.lastIndexOf(',');
  const isDecimalComma =
    comma > digits.lastIndexOf('.') &&
    digits.indexOf(',') === comma &&
    digits.length - comma - 1 !== 3;
  digits = isDecimalComma
    ? digits.replaceAll('.', '').replace(',', '.')
    : digits.replaceAll(',', '');
  const amount = /\d/.test(digits) ? Number(digits) : Number.NaN;
  if (!Number.isFinite(amount)) {
    return null;
  }
  return negative && amount !== 0 ? -amount : amount;
}

const DEBT_TYPES = new Set(['credit', 'credit_card', 'liability', 'loan']);

/** Cards and loans: the bank shows what is owed as a positive, the books as a negative. */
export const isDebtAccount = (accountType: string) => DEBT_TYPES.has(accountType.toLowerCase());

/** A balance the way the bank shows it, and back again: the flip is its own inverse. */
export const flipForBank = (balance: number, debt: boolean) =>
  debt && balance !== 0 ? -balance : balance;

/** What the bank says minus what the books hold, to the cent. */
export const gapToBank = (bank: number, ledger: number) =>
  Math.round((bank - ledger) * 100) / 100 || 0;
