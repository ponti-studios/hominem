const DEBT_TYPES = new Set(['credit', 'credit_card', 'loan']);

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
