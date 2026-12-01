import { describe, expect, it } from 'vitest';

import type { SyncDoctrine } from './finance.doctrine.schema';
import {
  categorize,
  classifyRow,
  EMPTY_DOCTRINE,
  normalizeMerchant,
  plaidBodySchema,
  plaidItemsToRows,
  routeRow,
  starlingFeedsToItems,
  starlingItemsToRows,
  tagsFor,
  type FinanceAccountRoute,
  type StarlingItem,
} from './ingest';

const doctrine: SyncDoctrine = {
  ...EMPTY_DOCTRINE,
  amountRules: [{ merchant: 'Synth Sub', amountMinorUnits: [-1899], category: 'Subscriptions' }],
  merchantRules: [{ pattern: 'synth', category: 'Food' }],
  transferMerchants: [{ pattern: 'synth transfer', unlessAccountContains: 'transfer' }],
  incomePatterns: [{ pattern: 'synth payroll' }],
  tagRules: [{ pattern: 'synth', tags: ['Dining Out'] }],
  coffeePatterns: ['roasters'],
};

const accounts: FinanceAccountRoute[] = [
  {
    id: 'starling',
    name: 'Current',
    accountType: 'checking',
    currencyCode: 'GBP',
    lifecycleStatus: 'open',
    balance: 0,
    provider: 'starling',
    providerAccountId: 'account-a',
    accountNumber: null,
  },
  {
    id: 'card',
    name: 'Card',
    accountType: 'credit',
    currencyCode: 'USD',
    lifecycleStatus: 'open',
    balance: 0,
    provider: 'plaid',
    providerAccountId: null,
    accountNumber: '4242',
  },
];

describe('wealth-manager ingest', () => {
  it('preserves ordered doctrine classification and tag behavior', () => {
    expect(normalizeMerchant('SYNTH-ROASTERS.COM')).toBe('synth roasters com');
    expect(categorize('Synth Sub', -1899, doctrine)).toBe('Subscriptions');
    expect(categorize('Synth Sub', -899, doctrine)).toBe('Food');
    expect(classifyRow('Synth Transfer', -100, 'Current', doctrine)).toBe('Transfers');
    expect(classifyRow('Synth Transfer', -100, 'Transfer account', doctrine)).toBe('');
    expect(classifyRow('Synth Payroll', 100, 'Current', doctrine)).toBe('Income');
    expect(classifyRow('Synth Payroll', -100, 'Current', doctrine)).toBe('');
    expect(tagsFor('Synth Roasters', 'Food', doctrine)).toEqual(['Coffee']);
  });

  it('routes only unique provider identities', () => {
    const row = {
      date: '2026-01-01',
      label: 'Starling',
      route: { provider: 'starling' as const, providerAccountId: 'account-a' },
      merchant: 'Synthetic',
      amount: -1,
      currency: 'GBP',
      tags: [],
      source: 'Starling API',
      orderNumber: '',
      category: '',
    };
    expect(routeRow(row, accounts).account?.id).toBe('starling');
    expect(
      routeRow({ ...row, route: { provider: 'plaid', mask: '4242' } }, accounts).account?.id,
    ).toBe('card');
    const plaidRoute = { provider: 'plaid' as const, providerAccountId: 'p-new', mask: '4242' };
    const linked = {
      ...accounts[1],
      id: 'linked',
      providerAccountId: 'p-new',
      accountNumber: null,
    };
    // The bank's account ID beats a matching mask.
    expect(routeRow({ ...row, route: plaidRoute }, [...accounts, linked]).account?.id).toBe(
      'linked',
    );
    // Two banks can share last digits: one never lands in an account linked to the other.
    const taken = { ...accounts[1], id: 'taken', providerAccountId: 'p-other' };
    const pulled = new Set(['p-new', 'p-other']);
    expect(routeRow({ ...row, route: plaidRoute }, [taken], { accountIds: pulled }).ok).toBe(false);
    // Two connected accounts ending the same way: only an ID link can tell them apart.
    const sharedMasks = new Set([plaidRoute.mask]);
    expect(routeRow({ ...row, route: plaidRoute }, accounts, { sharedMasks }).reason).toMatch(
      /link this one/,
    );
    // An ID the bank no longer reports doesn't block the mask.
    expect(routeRow({ ...row, route: plaidRoute }, [taken]).account?.id).toBe('taken');
    expect(routeRow(row, [accounts[0], { ...accounts[0], id: 'other' }]).reason).toMatch(
      /ambiguous/,
    );
    expect(routeRow({ ...row, route: undefined }, accounts).reason).toMatch(/no routing identity/);
  });

  it('keeps Starling IDs, flags pending rows and skips dead ones', () => {
    const item: StarlingItem = {
      feedItemUid: 'feed-1',
      date: '2026-01-01',
      merchant: 'Synthetic',
      amount: -5,
      currency: 'GBP',
      direction: 'OUT',
      status: 'SETTLED',
      reference: null,
      accountUid: 'account-a',
      src: 'INTERNAL_TRANSFER',
      space: 'Bills',
    };
    const rows = starlingItemsToRows(
      [item, { ...item, status: 'PENDING' }, { ...item, status: 'DECLINED' }],
      doctrine,
    );
    expect(rows).toMatchObject([
      {
        externalId: 'feed-1',
        route: { provider: 'starling', providerAccountId: 'account-a' },
        merchant: 'Bills',
        category: 'Transfers',
        pending: false,
      },
      { externalId: 'feed-1', pending: true },
    ]);
  });

  it('applies account-name rule exemptions using the mapped Starling account', () => {
    const item: StarlingItem = {
      feedItemUid: 'feed-1',
      date: '2026-01-01',
      merchant: 'Synth Transfer',
      amount: -5,
      currency: 'GBP',
      direction: 'OUT',
      status: 'SETTLED',
      reference: null,
      accountUid: 'account-a',
      src: null,
      space: null,
    };
    expect(starlingItemsToRows([item], doctrine, accounts)[0].category).toBe('Transfers');
    expect(
      starlingItemsToRows([item], doctrine, [{ ...accounts[0], name: 'Transfer account' }])[0]
        .category,
    ).toBe('Food');
  });

  it.for([
    [
      'a summer evening in UTC is already tomorrow in the UK',
      '2026-07-01T23:30:00.000Z',
      '2026-07-02',
    ],
    ['a winter evening in UTC is still today in the UK', '2026-01-01T23:30:00.000Z', '2026-01-01'],
    ['a timestamp that carries its own offset', '2026-07-02T00:30:00+01:00', '2026-07-02'],
    ['the clocks going back, just after 01:00 GMT', '2026-10-25T01:30:00.000Z', '2026-10-25'],
  ])('dates a Starling purchase by the UK calendar: %s', ([, transactionTime, date]) => {
    const [item] = starlingFeedsToItems([
      {
        accountUid: 'account-a',
        currency: 'GBP',
        space: null,
        feedItems: [
          {
            feedItemUid: 'feed-late',
            transactionTime,
            counterPartyName: 'Synthetic cafe',
            direction: 'OUT',
            status: 'SETTLED',
            amount: { minorUnits: 350, currency: 'GBP' },
          },
        ],
      },
    ]);
    expect(item.date).toBe(date);
  });

  it('normalizes raw Starling feed amounts and retains their bank identity', () => {
    const items = starlingFeedsToItems([
      {
        accountUid: 'account-a',
        currency: 'GBP',
        space: null,
        feedItems: [
          {
            feedItemUid: 'feed-1',
            transactionTime: '2026-01-01T10:00:00Z',
            counterPartyName: 'Synthetic',
            amount: { minorUnits: '1234', currency: 'GBP' },
            direction: 'OUT',
            status: 'SETTLED',
          },
        ],
      },
    ]);
    expect(starlingItemsToRows(items, doctrine)[0]).toMatchObject({
      amount: -12.34,
      externalId: 'feed-1',
      route: { provider: 'starling', providerAccountId: 'account-a' },
    });
  });

  it('keeps Plaid IDs, negates outflow, flags pending rows and holds missing masks', () => {
    const body = plaidBodySchema.parse({
      accounts: [{ account_id: 'p1', name: 'Card', mask: '4242' }],
      transactions: [
        {
          account_id: 'p1',
          transaction_id: 'txn-1',
          date: '2026-01-01',
          name: 'Synth Sub',
          amount: 18.99,
          iso_currency_code: 'USD',
        },
        {
          account_id: 'missing',
          transaction_id: 'txn-2',
          date: '2026-01-01',
          name: 'Other',
          amount: 1,
          iso_currency_code: 'USD',
        },
        {
          account_id: 'p1',
          transaction_id: 'pending',
          date: '2026-01-01',
          name: 'Pending',
          amount: 1,
          pending: true,
        },
      ],
    });
    const rows = plaidItemsToRows(body, doctrine);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ externalId: 'pending', pending: true });
    expect(rows[0]).toMatchObject({
      externalId: 'txn-1',
      amount: -18.99,
      category: 'Subscriptions',
      route: { provider: 'plaid', providerAccountId: 'p1', mask: '4242' },
    });
    expect(routeRow(rows[1], accounts).ok).toBe(false);
  });
});
