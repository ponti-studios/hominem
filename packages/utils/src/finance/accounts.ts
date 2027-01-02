const ACCOUNT_GROUPS = [
  { label: 'Cash', types: ['cash', 'checking', 'savings', 'depository'] },
  { label: 'Credit cards', types: ['credit', 'credit_card'] },
  { label: 'Investments', types: ['investment', 'retirement', 'brokerage'] },
  { label: 'Loans', types: ['loan'] },
] as const;

type BalanceAccount = {
  accountType: string;
  currencyCode: string;
  balanceCents: number;
};

/**
 * One total per currency; amounts in different currencies never add up. The currency with the
 * most accounts comes first.
 */
export function totalsByCurrency(accounts: BalanceAccount[]) {
  const totals = new Map<string, { cents: number; count: number }>();
  for (const account of accounts) {
    const total = totals.get(account.currencyCode) ?? { cents: 0, count: 0 };
    totals.set(account.currencyCode, {
      cents: total.cents + account.balanceCents,
      count: total.count + 1,
    });
  }
  return [...totals]
    .sort(([, left], [, right]) => right.count - left.count)
    .map(([currencyCode, { cents }]) => ({ currencyCode, cents }));
}

export function groupAccounts<T extends BalanceAccount>(accounts: T[]) {
  const labelFor = (type: string) =>
    ACCOUNT_GROUPS.find((group) => group.types.some((known) => known === type.toLowerCase()))
      ?.label ?? 'Other';
  return [...ACCOUNT_GROUPS.map((group) => group.label), 'Other' as const].flatMap((label) => {
    const members = accounts.filter((account) => labelFor(account.accountType) === label);
    return members.length > 0
      ? [{ label, accounts: members, totals: totalsByCurrency(members) }]
      : [];
  });
}
