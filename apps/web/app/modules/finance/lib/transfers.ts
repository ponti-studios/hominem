type Leg = { accountName: string; amount: number; postedOn: string };
type Pair = { first: Leg; second: Leg; linked: boolean };

/** Money leaves the account with the negative leg and arrives in the other. */
export function pairDirection<P extends { first: Leg; second: Leg }>(pair: P) {
  return pair.first.amount < 0 || pair.second.amount > 0
    ? { from: pair.first, to: pair.second }
    : { from: pair.second, to: pair.first };
}

/** "Dec 3", from a YYYY-MM-DD date, in the reader's own calendar day. */
export function shortDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

/** Pairs still waiting to be linked come first; order is otherwise kept. */
export function unlinkedFirst<P extends Pick<Pair, 'linked'>>(pairs: readonly P[]): P[] {
  return [...pairs.filter((pair) => !pair.linked), ...pairs.filter((pair) => pair.linked)];
}
