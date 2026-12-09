type StatusTone = 'ok' | 'warning' | 'danger';

const DAY_MS = 86_400_000;
const DEBT_TYPES = new Set(['credit', 'credit_card', 'loan']);

/** Cards and loans: the bank shows what you owe as a positive, the ledger as a negative. */
export function isDebtAccount(accountType: string): boolean {
  return DEBT_TYPES.has(accountType.toLowerCase());
}

function ageLabel(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/** How recently an account was matched to the bank, and how worried to be about it. */
export function matchStatus(
  lastMatched: string | null,
  today: Date,
): { tone: StatusTone; label: string } {
  if (!lastMatched) return { tone: 'warning', label: 'Never matched' };
  const then = Date.parse(`${lastMatched}T00:00:00Z`);
  if (Number.isNaN(then)) return { tone: 'warning', label: 'Never matched' };
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const days = Math.max(0, Math.round((now - then) / DAY_MS));
  const tone: StatusTone = days <= 30 ? 'ok' : days <= 90 ? 'warning' : 'danger';
  return { tone, label: `Matched ${ageLabel(days)}` };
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
