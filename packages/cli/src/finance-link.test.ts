import { describe, expect, it } from 'vitest';

import { linkAccounts, type BankAccount, type Prompts } from './finance-link.js';

function bank(id: string, name: string, extra: Partial<BankAccount> = {}): BankAccount {
  return {
    provider: 'starling',
    id,
    name,
    currency: 'GBP',
    mask: null,
    accountType: 'checking',
    suggested: true,
    ...extra,
  };
}

const starling = [bank('bank-main', 'Personal'), bank('bank-saver', 'Saver')];

function account(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: id,
    accountType: 'checking',
    currencyCode: 'GBP',
    balance: 0,
    provider: null,
    providerAccountId: null,
    accountNumber: null,
    ...extra,
  };
}

function setup(options: {
  accounts?: ReturnType<typeof account>[];
  answers?: Record<string, string>;
  confirmed?: boolean;
  refuse?: string;
  dryRun?: boolean;
  banks?: BankAccount[];
  nameTaken?: boolean;
  complete?: boolean;
}) {
  const accounts = options.accounts ?? [
    account('main'),
    account('saver'),
    account('dollars', { currencyCode: 'USD' }),
  ];
  const offered: Array<Array<string | null>> = [];
  const updates: Array<Record<string, unknown>> = [];
  const lines: string[] = [];
  const prompts: Prompts = {
    pickMany: async (_message, choices) => choices.map((choice) => choice.value),
    pickOne: async (message, choices) => {
      offered.push(choices.map((choice) => choice.value));
      const answer = Object.entries(options.answers ?? {}).find(([name]) => message.includes(name));
      return answer?.[1] ?? null;
    },
    confirm: async () => options.confirmed ?? true,
  };
  const run = () =>
    linkAccounts({
      bankAccounts: options.banks ?? starling,
      complete: options.complete,
      prompts,
      dryRun: options.dryRun ?? false,
      print: (line) => lines.push(line),
      call: async (tool, args) => {
        if (tool === 'finance_accounts') return { accounts };
        updates.push(args);
        if (tool === 'finance_account_create') {
          return { name: args.name, created: !options.nameTaken };
        }
        const reason = args.accountId === options.refuse ? 'identity_conflict' : null;
        return { updated: !reason, reason };
      },
    });
  return { run, offered, updates, lines };
}

const answers = { Personal: 'main', Saver: 'saver' };

describe('finance link', () => {
  it('previews every pair before saving any', async () => {
    const test = setup({ answers });
    await expect(test.run()).resolves.toBe(0);
    expect(test.updates.map((update) => [update.accountId, update.dryRun])).toEqual([
      ['main', true],
      ['saver', true],
      ['main', false],
      ['saver', false],
    ]);
    expect(test.updates[2]).toMatchObject({
      provider: 'starling',
      providerAccountId: 'bank-main',
    });
  });

  it('only offers unlinked accounts in the same currency, each once', async () => {
    const test = setup({ answers });
    await test.run();
    expect(test.offered).toEqual([
      ['main', 'saver', 'create', null],
      ['saver', 'create', null],
    ]);
  });

  it('leaves existing links alone', async () => {
    const test = setup({
      accounts: [
        account('main', { provider: 'starling', providerAccountId: 'bank-main' }),
        account('other', { provider: 'plaid' }),
        account('saver'),
      ],
      answers,
    });
    await test.run();
    expect(test.offered).toEqual([['saver', 'create', null]]);
    expect(test.updates.every((update) => update.accountId === 'saver')).toBe(true);
  });

  it.each([{ dryRun: true }, { confirmed: false }])('saves nothing with %j', async (options) => {
    const test = setup({ answers, ...options });
    await expect(test.run()).resolves.toBe(0);
    expect(test.updates.every((update) => update.dryRun === true)).toBe(true);
  });

  it('saves nothing when any pair is refused', async () => {
    const test = setup({ answers, refuse: 'saver' });
    await expect(test.run()).rejects.toThrow('identity_conflict');
    expect(test.updates.every((update) => update.dryRun === true)).toBe(true);
  });

  it('writes nothing when everything is skipped', async () => {
    const test = setup({});
    await expect(test.run()).resolves.toBe(0);
    expect(test.updates).toEqual([]);
    expect(test.lines).toContain('Nothing to link.');
  });

  const card = bank('plaid-card', 'Card', {
    provider: 'plaid',
    currency: 'USD',
    mask: '4242',
    accountType: 'credit_card',
  });

  it('links a Plaid account, offering the one with the same last digits first', async () => {
    const test = setup({
      banks: [card],
      accounts: [
        account('other', { currencyCode: 'USD' }),
        account('card', { currencyCode: 'USD', provider: 'plaid', accountNumber: '4242' }),
      ],
      answers: { Card: 'card' },
    });
    await expect(test.run()).resolves.toBe(0);
    expect(test.offered).toEqual([['card', 'other', 'create', null]]);
    expect(test.updates.at(-1)).toMatchObject({
      accountId: 'card',
      provider: 'plaid',
      providerAccountId: 'plaid-card',
      accountNumber: '4242',
      dryRun: false,
    });
  });

  it.each([
    { name: 'offers', complete: true, offered: ['card', 'create', null] },
    { name: 'holds back', complete: false, offered: ['create', null] },
  ])('$name a link left over from reconnecting', async ({ complete, offered }) => {
    const test = setup({
      banks: [card],
      complete,
      accounts: [
        account('card', {
          currencyCode: 'USD',
          provider: 'plaid',
          providerAccountId: 'old-id',
          accountNumber: '4242',
        }),
        // Different last digits: nothing says it's the same account.
        account('unrelated', {
          currencyCode: 'USD',
          provider: 'plaid',
          providerAccountId: 'gone',
          accountNumber: '1111',
        }),
      ],
    });
    await test.run();
    expect(test.offered).toEqual([offered]);
  });

  it('creates an account only when that is picked', async () => {
    const test = setup({ banks: [card], accounts: [], answers: { Card: 'create' } });
    await expect(test.run()).resolves.toBe(0);
    expect(test.updates.map((update) => update.dryRun)).toEqual([true, false]);
    expect(test.updates[1]).toMatchObject({
      name: 'Card ••4242',
      currencyCode: 'USD',
      accountType: 'credit_card',
      provider: 'plaid',
      providerAccountId: 'plaid-card',
    });
  });

  it('gives each new account its own name', async () => {
    const test = setup({
      banks: [bank('one', 'Personal'), bank('two', 'Personal')],
      accounts: [account('Starling Personal', { currencyCode: 'USD' })],
      answers: { Personal: 'create' },
    });
    await expect(test.run()).resolves.toBe(0);
    expect(test.updates.filter((update) => !update.dryRun).map((update) => update.name)).toEqual([
      'Starling Personal (2)',
      'Starling Personal (3)',
    ]);
  });

  it('saves nothing when the server already has the name', async () => {
    const test = setup({
      banks: [card],
      accounts: [],
      answers: { Card: 'create' },
      nameTaken: true,
    });
    await expect(test.run()).rejects.toThrow('an account with that name exists');
    expect(test.updates.every((update) => update.dryRun === true)).toBe(true);
  });
});
