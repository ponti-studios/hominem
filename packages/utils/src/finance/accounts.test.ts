import { describe, expect, it } from 'vitest';

import { groupAccounts, totalsByCurrency } from './accounts';

describe('groupAccounts', () => {
  it('groups by kind in a fixed order and never mixes currencies', () => {
    const groups = groupAccounts([
      { accountType: 'loan', currencyCode: 'USD', balanceCents: -500 },
      { accountType: 'checking', currencyCode: 'USD', balanceCents: 100 },
      { accountType: 'depository', currencyCode: 'GBP', balanceCents: 200 },
      { accountType: 'savings', currencyCode: 'USD', balanceCents: 50 },
      { accountType: 'mystery', currencyCode: 'USD', balanceCents: 1 },
    ]);

    expect(groups.map((group) => group.label)).toEqual(['Cash', 'Loans', 'Other']);
    expect(groups[0]?.totals).toEqual([
      { currencyCode: 'USD', cents: 150 },
      { currencyCode: 'GBP', cents: 200 },
    ]);
  });
});

describe('totalsByCurrency', () => {
  it('leads with the currency most accounts use', () => {
    const account = (currencyCode: string, balanceCents: number) => ({
      accountType: 'checking',
      currencyCode,
      balanceCents,
    });

    expect(
      totalsByCurrency([account('EUR', -100), account('USD', 500), account('USD', 200)]),
    ).toEqual([
      { currencyCode: 'USD', cents: 700 },
      { currencyCode: 'EUR', cents: -100 },
    ]);
  });
});
