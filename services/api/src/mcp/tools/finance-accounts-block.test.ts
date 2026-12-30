import { parseBlock } from '@hominem/chat';
import { describe, expect, it } from 'vitest';

import { financeAccountsBlock } from './finance-accounts-block';

const account = (overrides: Record<string, unknown> = {}) => ({
  id: 'acct-1',
  name: 'Starling Bank',
  accountType: 'checking',
  currencyCode: 'GBP',
  allowedCurrencies: ['GBP'],
  lifecycleStatus: 'open',
  includeInNetWorth: true,
  balance: 1250.5,
  provider: 'starling',
  providerAccountId: 'provider-1',
  accountNumber: null,
  ...overrides,
});

describe('financeAccountsBlock', () => {
  it('renders accounts as a clickable list with balances', () => {
    const block = financeAccountsBlock({
      accounts: [
        account(),
        account({
          id: 'acct-2',
          name: 'Barclays View',
          accountType: 'credit_card',
          lifecycleStatus: 'historical',
          includeInNetWorth: false,
        }),
      ],
      count: 2,
      totalCount: 2,
    });
    expect(parseBlock({ ...block, id: 'block-accounts' }).status).toBe('ready');
    expect(block).toMatchObject({
      type: 'list',
      data: {
        title: 'Accounts',
        totalRows: 2,
        rows: [
          {
            id: 'acct-1',
            title: 'Starling Bank',
            subtitle: 'checking',
            href: '/finance/accounts/acct-1',
            value: { kind: 'money', amount: 1250.5, currency: 'GBP' },
          },
          {
            id: 'acct-2',
            title: 'Barclays View',
            subtitle: 'historical credit card',
            href: '/finance/accounts/acct-2',
          },
        ],
      },
    });
  });

  it('omits an empty account list', () => {
    expect(financeAccountsBlock({ accounts: [], count: 0, totalCount: 0 })).toBeNull();
  });
});
