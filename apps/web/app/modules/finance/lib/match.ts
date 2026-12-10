const CARD_TYPES = new Set(['credit', 'credit_card']);
const DEBT_TYPES = new Set([...CARD_TYPES, 'loan']);

/**
 * A card that owes *you* (after a refund or overpayment) has a plain positive balance, which reads
 * like debt next to the word "card". Say it's credit.
 */
export function labelCardCredit(formatted: string, balance: number, accountType: string): string {
  return balance > 0 && CARD_TYPES.has(accountType.toLowerCase())
    ? `${formatted} credit`
    : formatted;
}

/** Cards and loans: the bank shows what you owe as a positive, the ledger as a negative. */
export function isDebtAccount(accountType: string): boolean {
  return DEBT_TYPES.has(accountType.toLowerCase());
}

/** The ledger balance the way the bank would show it. */
export function balanceAsBankShows(ledger: number, debt: boolean): number {
  return debt ? -ledger : ledger;
}

/** What the bank says minus what we have, in cents. `null` while the field isn't a number. */
export function gapToBank(bankText: string, ledger: number, debt: boolean): number | null {
  if (bankText === '' || bankText === '-' || bankText === '.' || bankText === '-.') return null;
  const bank = Number(bankText);
  if (!Number.isFinite(bank)) return null;
  return Math.round((bank - balanceAsBankShows(ledger, debt)) * 100) / 100;
}

/** The balance to post: debt accounts store what you owe as a negative. */
export function targetBalance(bankText: string, debt: boolean): number | null {
  if (gapToBank(bankText, 0, false) === null) return null;
  const bank = Number(bankText);
  return debt ? -bank : bank;
}
