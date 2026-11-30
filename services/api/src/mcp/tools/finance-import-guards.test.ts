import { db } from '@hominem/db/core';
import { removeUsers, resetUsers, seedAccount } from '@hominem/finance-services/test/factory';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { structuredContent } from '../../testkit/fixtures/mcp-content';
import { callTool, getToolDefinition } from '../tool-registry';
import './finance';

type Content = Record<string, unknown> & {
  received?: number;
  upserted?: number;
  created?: number;
  updated?: number;
  rejected?: Array<{ index: number; reason: string }>;
};

const content = structuredContent<Content>;

const guardUser = 'f2000000-0000-4000-8000-000000000101';
const allowUser = 'f2000000-0000-4000-8000-000000000102';
const multiUser = 'f2000000-0000-4000-8000-000000000103';
const guardCheckingId = 'f2000003-0000-4000-8000-000000000101';
const allowCheckingId = 'f2000003-0000-4000-8000-000000000102';
const multiCheckingId = 'f2000003-0000-4000-8000-000000000103';

const oneRow = (account: string) => ({
  postedOn: '2026-11-01',
  account,
  description: 'Guard Row',
  amountCents: -100,
  source: 'copilot-money',
  currencyCode: 'USD',
});

beforeAll(async () => {
  await resetUsers(guardUser, allowUser, multiUser);
  const guardAccount = { name: 'Guard Checking' };
  await seedAccount({ ...guardAccount, id: guardCheckingId, userId: guardUser });
  await seedAccount({ ...guardAccount, id: allowCheckingId, userId: allowUser });
  await seedAccount({
    ...guardAccount,
    id: multiCheckingId,
    userId: multiUser,
    allowedCurrencies: ['GBP'],
  });
});

afterAll(() => removeUsers(guardUser, allowUser, multiUser));

describe('replace guards', () => {
  it('refuses replace without iUnderstand', async () => {
    await expect(
      callTool(guardUser, 'finance_transactions_import', {
        mode: 'replace',
        transactions: [oneRow('Guard Checking')],
      }),
    ).rejects.toThrow(/requires iUnderstand/);
  });

  it('replaces with iUnderstand and a fully valid payload, with no prior dry run', async () => {
    await callTool(guardUser, 'finance_transactions_import', {
      mode: 'append',
      transactions: [oneRow('Guard Checking')],
    });
    const replaced = await callTool(guardUser, 'finance_transactions_import', {
      mode: 'replace',
      iUnderstand: true,
      transactions: [oneRow('Guard Checking')],
    });
    expect(content(replaced)).toMatchObject({ received: 1, upserted: 1, created: 1 });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select('description')
      .where('userId', '=', guardUser)
      .execute();
    expect(rows.map((row) => row.description)).toEqual(['Guard Row']);
  });

  it('refuses replace when any row would be rejected, without wiping', async () => {
    await callTool(multiUser, 'finance_transactions_import', {
      mode: 'append',
      transactions: [oneRow('Guard Checking')],
    });
    await expect(
      callTool(multiUser, 'finance_transactions_import', {
        mode: 'replace',
        iUnderstand: true,
        transactions: [oneRow('Guard Checking'), oneRow('Missing Bank …0000')],
      }),
    ).rejects.toThrow(/would be rejected/);
    const survivors = await db
      .selectFrom('app.financeTransactions')
      .select('description')
      .where('userId', '=', multiUser)
      .execute();
    expect(survivors.map((row) => row.description)).toEqual(['Guard Row']);
  });
});

describe('pending rows', () => {
  it('stores pending rows as pending in batch and single paths', async () => {
    const batch = await callTool(allowUser, 'finance_transactions_import', {
      mode: 'append',
      transactions: [
        oneRow('Guard Checking'),
        { ...oneRow('Guard Checking'), description: 'Pending Coffee', pending: true },
      ],
    });
    expect(content(batch)).toMatchObject({ received: 2, created: 2, rejected: [] });
    await callTool(allowUser, 'finance_transaction_upsert', {
      ...oneRow('Guard Checking'),
      description: 'Pending Lunch',
      pending: true,
    });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select(['description', 'pending'])
      .where('userId', '=', allowUser)
      .orderBy('description')
      .execute();
    expect(rows).toEqual([
      { description: 'Guard Row', pending: false },
      { description: 'Pending Coffee', pending: true },
      { description: 'Pending Lunch', pending: true },
    ]);
  });
});

describe('pending dry run', () => {
  it('counts a row whose only change is that it posted', async () => {
    const row = { ...oneRow('Guard Checking'), description: 'Dry Run Pending' };
    await callTool(allowUser, 'finance_transactions_import', {
      mode: 'append',
      transactions: [{ ...row, pending: true }],
    });
    const posted = { mode: 'append', transactions: [{ ...row, pending: false }] };
    const preview = await callTool(allowUser, 'finance_transactions_import', {
      ...posted,
      dryRun: true,
    });
    expect(content(preview)).toMatchObject({ created: 0, updated: 1 });
    const applied = await callTool(allowUser, 'finance_transactions_import', posted);
    expect(content(applied)).toMatchObject({ created: 0, updated: 1 });
  });
});

describe('replace confirmation (B5)', () => {
  it('skips the elicitation when iUnderstand or a dry run already confirms', async () => {
    const definition = getToolDefinition('finance_transactions_import');
    expect(definition?.preview).toBeTypeOf('function');
    const preview = definition!.preview!;
    const row = oneRow('Guard Checking');
    // Non-null preview => the server elicits; null => it proceeds without one.
    expect(await preview(guardUser, { mode: 'replace', transactions: 'not-an-array' })).toBeNull();
    expect(await preview(guardUser, { mode: 'replace', transactions: [row] })).not.toBeNull();
    expect(
      await preview(guardUser, { mode: 'replace', iUnderstand: true, transactions: [row] }),
    ).toBeNull();
    expect(
      await preview(guardUser, { mode: 'replace', dryRun: true, transactions: [row] }),
    ).toBeNull();
    expect(await preview(guardUser, { mode: 'append', transactions: [row] })).toBeNull();
  });
});

describe('multi-currency allowlist', () => {
  const gbpRow = {
    postedOn: '2026-11-02',
    account: 'Guard Checking',
    description: 'London Spend',
    amountCents: -5000,
    source: 'copilot-money',
    currencyCode: 'GBP',
  };

  it('rejects cross-currency rows without the allowlist', async () => {
    const result = await callTool(guardUser, 'finance_transactions_import', {
      mode: 'append',
      transactions: [gbpRow],
    });
    expect(content(result).rejected).toEqual([{ index: 0, reason: 'currency_mismatch' }]);
  });

  it('accepts an account-owned GBP allowance and still rejects EUR', async () => {
    const gbp = await callTool(multiUser, 'finance_transactions_import', {
      mode: 'append',
      dryRun: true,
      transactions: [gbpRow],
    });
    expect(content(gbp).rejected).toEqual([]);

    const eur = await callTool(multiUser, 'finance_transactions_import', {
      mode: 'append',
      dryRun: true,
      transactions: [{ ...gbpRow, description: 'Euro Spend', currencyCode: 'EUR' }],
    });
    expect(content(eur).rejected).toEqual([{ index: 0, reason: 'currency_mismatch' }]);

    const upsert = await callTool(multiUser, 'finance_transaction_upsert', {
      ...gbpRow,
      description: 'Direct GBP Upsert',
    });
    expect(content(upsert)).toMatchObject({ accountId: multiCheckingId });

    const strict = await callTool(guardUser, 'finance_transactions_import', {
      mode: 'append',
      dryRun: true,
      multiCurrencyAccounts: ['Guard Checking'],
      transactions: [gbpRow],
    });
    expect(content(strict).rejected).toEqual([{ index: 0, reason: 'currency_mismatch' }]);
  });
});
