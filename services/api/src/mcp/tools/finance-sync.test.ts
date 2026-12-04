import { db, sql } from '@hominem/db/core';
import {
  removeUsers,
  resetUsers,
  seedAccounts,
  seedCategory,
  seedTag,
  seedTransactions,
} from '@hominem/finance-services/test/factory';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { importSyncDoctrine } from '../../application/finance.doctrine.service';
import { updateFinanceTransactions } from '../../application/finance.transactions-management.service';
import { starlingFeed } from '../../testkit/fixtures/finance-providers';
import { callTool } from '../tool-registry';
import './finance';

const userId = 'f2000134-0000-4000-8000-000000000001';
const otherUserId = 'f2000134-0000-4000-8000-000000000002';
const checkingId = 'f2000135-0000-4000-8000-000000000001';
const cardId = 'f2000135-0000-4000-8000-000000000002';
const otherCheckingId = 'f2000135-0000-4000-8000-000000000003';

beforeEach(async () => {
  await resetUsers(userId, otherUserId);
  await seedAccounts(userId, [
    {
      id: checkingId,
      name: 'Synthetic Current',
      accountType: 'checking',
      provider: 'starling',
      providerAccountId: 'bank-a',
    },
    {
      id: cardId,
      name: 'Synthetic Card',
      accountType: 'credit',
      provider: 'plaid',
      mask: '4242',
    },
    {
      id: otherCheckingId,
      userId: otherUserId,
      name: 'Other Current',
      accountType: 'checking',
      provider: 'starling',
      providerAccountId: 'bank-a',
    },
  ]);
  await importSyncDoctrine(userId, {
    doctrine: {
      version: 1,
      merchantRules: [{ pattern: 'synth coffee', category: 'Food' }],
      tagRules: [{ pattern: 'synth coffee', tags: ['Coffee'] }],
      amountRules: [],
      transferMerchants: [{ pattern: 'synth transfer' }],
      incomePatterns: [],
      coffeePatterns: ['coffee'],
      lenses: [],
    },
  });
});

afterAll(() => removeUsers(userId, otherUserId));

const windows = { starling_since: '2026-01-01', plaid_since: '2026-01-01', until: '2026-01-05' };

const pendingRows = () =>
  db
    .selectFrom('app.financeTransactions')
    .select(['externalId', 'amount', 'postedOn', 'pending', 'excluded', 'notes'])
    .where('userId', '=', userId)
    .orderBy('externalId')
    .execute();

const plaidSync = (
  transactions: Array<Record<string, unknown>>,
  presentIds = transactions.map((transaction) => String(transaction.transaction_id)),
) =>
  callTool(userId, 'finance_sync', {
    windows,
    plaid: {
      present_ids: presentIds,
      accounts: [{ account_id: 'p-account', name: 'Card', mask: '4242' }],
      transactions: transactions.map((transaction) => ({
        account_id: 'p-account',
        date: '2026-01-03',
        name: 'Synthetic purchase',
        amount: 3,
        iso_currency_code: 'USD',
        ...transaction,
      })),
    },
  });

describe('finance_sync pending transactions', () => {
  it('stores a Starling pending row, posts it in place, and keeps the hand note', async () => {
    const first = await callTool(userId, 'finance_sync', {
      windows,
      starling: [starlingFeed({ status: 'PENDING' })],
    });
    expect(first.structuredContent).toMatchObject({
      added: 1,
      watermarks: { starling_max: null },
    });
    const [held] = await db
      .selectFrom('app.financeTransactions')
      .select('id')
      .where('userId', '=', userId)
      .execute();
    await updateFinanceTransactions(userId, [held.id], { action: 'notes', value: 'Mine' });

    const posted = { windows, starling: [starlingFeed({ amount: -6 })] };
    const second = await callTool(userId, 'finance_sync', posted);
    expect(second.structuredContent).toMatchObject({
      added: 0,
      updated: 1,
      warnings: [expect.stringContaining('Posted:')],
    });
    const third = await callTool(userId, 'finance_sync', posted);
    expect(third.structuredContent).toMatchObject({ added: 0, updated: 0, warnings: [] });
    const rows = await pendingRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ pending: false, excluded: false, notes: 'Mine' });
    expect(Number(rows[0].amount)).toBe(-6);
  });

  it('excludes a declined Starling pending row and says so once', async () => {
    await callTool(userId, 'finance_sync', {
      windows,
      starling: [starlingFeed({ status: 'PENDING' })],
    });
    const declined = { windows, starling: [starlingFeed({ status: 'DECLINED' })] };
    const result = await callTool(userId, 'finance_sync', declined);
    expect(result.structuredContent).toMatchObject({
      added: 0,
      warnings: [
        'Not stored: 1 Starling item(s) with status DECLINED.',
        expect.stringContaining('Cancelled by the bank:'),
      ],
    });
    const replay = await callTool(userId, 'finance_sync', declined);
    expect(replay.structuredContent).toMatchObject({
      warnings: ['Not stored: 1 Starling item(s) with status DECLINED.'],
    });
    expect(await pendingRows()).toMatchObject([{ pending: true, excluded: true }]);
  });

  it('leaves a retrying Starling row alone', async () => {
    await callTool(userId, 'finance_sync', {
      windows,
      starling: [starlingFeed({ status: 'PENDING' })],
    });
    await callTool(userId, 'finance_sync', {
      windows,
      starling: [starlingFeed({ status: 'RETRYING' })],
    });
    expect(await pendingRows()).toMatchObject([{ pending: true, excluded: false }]);
  });

  it('says so when a row that posts is still excluded', async () => {
    await plaidSync([{ transaction_id: 'p-back', pending: true }]);
    await plaidSync([]);
    const result = await plaidSync([{ transaction_id: 'p-back' }]);
    expect(result.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('still excluded')],
    });
    expect(await pendingRows()).toMatchObject([{ pending: false, excluded: true }]);
  });

  it('moves a Plaid pending row onto its posted ID instead of adding a twin', async () => {
    await plaidSync([{ transaction_id: 'p-pending', pending: true }]);
    const posted = await plaidSync([
      { transaction_id: 'p-posted', pending_transaction_id: 'p-pending', amount: 3.5 },
    ]);
    expect(posted.structuredContent).toMatchObject({ added: 0, updated: 1 });
    const rows = await pendingRows();
    expect(rows).toMatchObject([{ externalId: 'p-posted', pending: false, excluded: false }]);
    expect(Number(rows[0].amount)).toBe(-3.5);
  });

  it('excludes a Plaid pending row that vanishes from the feed', async () => {
    await plaidSync([
      { transaction_id: 'p-stays', pending: true },
      { transaction_id: 'p-vanishes', pending: true, amount: 9 },
    ]);
    const result = await plaidSync([{ transaction_id: 'p-stays', pending: true }]);
    expect(result.structuredContent).toMatchObject({
      added: 0,
      warnings: [expect.stringContaining('(-900 USD)')],
    });
    expect(await pendingRows()).toMatchObject([
      { externalId: 'p-stays', excluded: false },
      { externalId: 'p-vanishes', excluded: true },
    ]);
  });

  it('keeps a Plaid pending row that is listed in another chunk of the same pull', async () => {
    await plaidSync([{ transaction_id: 'p-other-chunk', pending: true }]);
    const result = await plaidSync([], ['p-other-chunk']);
    expect(result.structuredContent).toMatchObject({ warnings: [] });
    expect(await pendingRows()).toMatchObject([{ excluded: false }]);
  });

  it('excludes the last Plaid pending row when the pull comes back empty', async () => {
    await plaidSync([{ transaction_id: 'p-only', pending: true }]);
    await plaidSync([]);
    expect(await pendingRows()).toMatchObject([{ excluded: true }]);
  });
});

describe('finance_sync', () => {
  it('routes and classifies on the server, preserves provider IDs and never rewrites rows on resync', async () => {
    const input = {
      windows,
      starling: [starlingFeed(), starlingFeed({ feedItemUid: 'feed-2' })],
      plaid: {
        accounts: [{ account_id: 'p-account', name: 'Card', mask: '4242' }],
        transactions: [
          {
            account_id: 'p-account',
            transaction_id: 'plaid-1',
            date: '2026-01-03',
            name: 'Synthetic purchase',
            amount: 3,
            iso_currency_code: 'USD',
          },
        ],
      },
    };
    const preview = await callTool(userId, 'finance_sync', { ...input, dryRun: true });
    expect(preview.structuredContent).toMatchObject({ added: 3, dryRun: true, held: [] });
    expect(
      await db
        .selectFrom('app.financeTransactions')
        .select('id')
        .where('userId', '=', userId)
        .execute(),
    ).toHaveLength(0);

    const result = await callTool(userId, 'finance_sync', input);
    expect(result.structuredContent).toMatchObject({
      ok: true,
      added: 3,
      updated: 0,
      by_source: { 'Starling API': 2, Plaid: 1 },
    });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'externalId', 'accountId', 'categoryId'])
      .where('userId', '=', userId)
      .execute();
    expect(rows.map((row) => row.externalId).sort()).toEqual(['feed-1', 'feed-2', 'plaid-1']);
    const edited = rows.find((row) => row.externalId === 'feed-1')!;
    const category = await seedCategory({ userId, name: 'User category' });
    const tag = await seedTag({ ownerUserid: userId, name: 'User tag' });
    await updateFinanceTransactions(userId, [edited.id], {
      action: 'category',
      categoryId: category.id,
      tagIds: [tag.id],
    });
    await updateFinanceTransactions(userId, [edited.id], { action: 'notes', value: 'User note' });

    const replay = await callTool(userId, 'finance_sync', {
      windows,
      starling: [starlingFeed({ merchant: 'Corrected name', amount: -7 })],
    });
    expect(replay.structuredContent).toMatchObject({
      added: 0,
      updated: 0,
      ok: true,
      warnings: [expect.stringContaining('-700 USD')],
    });
    const stored = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'amount', 'description', 'categoryId', 'notes'])
      .where('id', '=', edited.id)
      .executeTakeFirstOrThrow();
    expect(stored).toMatchObject({
      description: 'Synth Coffee',
      categoryId: category.id,
      notes: 'User note',
    });
    expect(Number(stored.amount)).toBe(-5);
    expect(
      await db
        .selectFrom('app.tagAssignments')
        .select('tagId')
        .where('entityId', '=', edited.id)
        .execute(),
    ).toEqual([{ tagId: tag.id }]);
  });

  it('holds unknown and ambiguous identities without reading another owner’s accounts', async () => {
    const result = await callTool(otherUserId, 'finance_sync', {
      windows,
      starling: [starlingFeed(), starlingFeed({ feedItemUid: 'unknown', accountUid: 'not-owned' })],
      plaid: {
        accounts: [{ account_id: 'p-account', name: 'Card', mask: '4242' }],
        transactions: [
          {
            account_id: 'p-account',
            transaction_id: 'plaid-1',
            date: '2026-01-03',
            name: 'Synthetic purchase',
            amount: 3,
            iso_currency_code: 'USD',
          },
        ],
      },
    });
    expect(result.structuredContent).toMatchObject({
      added: 1,
      held: [
        expect.objectContaining({ externalId: 'unknown' }),
        expect.objectContaining({ externalId: 'plaid-1' }),
      ],
    });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select(['accountId'])
      .where('userId', '=', otherUserId)
      .execute();
    expect(rows).toEqual([{ accountId: otherCheckingId }]);
    expect(
      await db
        .selectFrom('app.financeTransactions')
        .select('id')
        .where('userId', '=', userId)
        .execute(),
    ).toHaveLength(0);
  });

  it('adopts an existing natural-key provider row before applying its stable ID', async () => {
    await callTool(userId, 'finance_transactions_import', {
      transactions: [
        {
          postedOn: '2026-01-02',
          account: checkingId,
          description: 'Synth Coffee',
          amountCents: -500,
          currencyCode: 'USD',
          source: 'starling',
          category: 'Previous category',
          notes: 'Existing note',
        },
      ],
    });
    const before = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'categoryId', 'notes'])
      .where('userId', '=', userId)
      .executeTakeFirstOrThrow();
    const input = { windows, starling: [starlingFeed()] };
    const preview = await callTool(userId, 'finance_sync', { ...input, dryRun: true });
    expect(preview.structuredContent).toMatchObject({ added: 0, updated: 1 });
    const result = await callTool(userId, 'finance_sync', input);
    expect(result.structuredContent).toMatchObject({ added: 0, updated: 1 });
    const after = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'externalId', 'categoryId', 'notes'])
      .where('userId', '=', userId)
      .execute();
    expect(after).toEqual([{ ...before, externalId: 'feed-1' }]);
  });

  it('matches a renamed older row instead of adding it twice or renaming it back', async () => {
    await callTool(userId, 'finance_transactions_import', {
      transactions: [
        {
          postedOn: '2026-01-02',
          account: checkingId,
          description: 'My coffee',
          amountCents: -500,
          currencyCode: 'USD',
          source: 'copilot-money',
        },
      ],
    });
    const input = { windows, starling: [starlingFeed()] };
    const first = await callTool(userId, 'finance_sync', input);
    expect(first.structuredContent).toMatchObject({
      added: 0,
      updated: 1,
      warnings: [expect.stringContaining('My coffee')],
    });
    const second = await callTool(userId, 'finance_sync', input);
    expect(second.structuredContent).toMatchObject({ added: 0, updated: 0, warnings: [] });
    expect(
      await db
        .selectFrom('app.financeTransactions')
        .select(['description', 'externalId'])
        .where('userId', '=', userId)
        .execute(),
    ).toEqual([{ description: 'My coffee', externalId: 'feed-1' }]);
  });

  it.each([
    { name: 'two days earlier under a shared name', postedOn: '2025-12-31', added: 0 },
    { name: 'three days earlier', postedOn: '2025-12-30', added: 1 },
    { name: 'nearby under another name', postedOn: '2026-01-01', added: 1, description: 'Rent' },
  ])('treats an imported row dated $name accordingly', async (older) => {
    await callTool(userId, 'finance_transactions_import', {
      transactions: [
        {
          postedOn: older.postedOn,
          account: checkingId,
          description: older.description ?? 'SYNTH COFFEE #12',
          amountCents: -500,
          currencyCode: 'USD',
          source: 'copilot-money',
        },
      ],
    });
    const input = {
      windows: { ...windows, starling_since: '2025-12-01' },
      starling: [starlingFeed()],
    };
    for (const dryRun of [true, false]) {
      const result = await callTool(userId, 'finance_sync', { ...input, dryRun });
      expect(result.structuredContent).toMatchObject({
        added: older.added,
        updated: 1 - older.added,
      });
    }
    expect(await pendingRows()).toHaveLength(1 + older.added);
  });

  it('adds no copies after a Plaid bank is connected again with new IDs', async () => {
    const pull = (account: string, transaction: string, pending = false) => ({
      windows,
      plaid: {
        accounts: [{ account_id: account, mask: '4242' }],
        present_ids: [transaction],
        transactions: [
          {
            transaction_id: transaction,
            account_id: account,
            date: '2026-01-02',
            amount: 12.5,
            iso_currency_code: 'USD',
            name: 'Synth Grocer',
            pending,
          },
        ],
      },
    });
    const relink = (providerAccountId: string) =>
      callTool(userId, 'finance_account_update', {
        accountId: cardId,
        provider: 'plaid',
        providerAccountId,
      });
    await relink('old-account');
    await callTool(userId, 'finance_sync', pull('old-account', 'old-id'));
    await relink('new-account');
    const result = await callTool(userId, 'finance_sync', pull('new-account', 'new-id'));
    expect(result.structuredContent).toMatchObject({ added: 0, updated: 1, held: [] });
    const again = await callTool(userId, 'finance_sync', pull('new-account', 'new-id'));
    expect(again.structuredContent).toMatchObject({ added: 0, updated: 0 });
  });

  it('adds the second of two identical purchases, even next to one older copy', async () => {
    const older = {
      postedOn: '2026-01-02',
      account: checkingId,
      description: 'Synth Coffee',
      amountCents: -500,
      currencyCode: 'USD',
      source: 'starling',
    };
    await callTool(userId, 'finance_transactions_import', { transactions: [older] });
    const input = { windows, starling: [starlingFeed(), starlingFeed({ feedItemUid: 'feed-2' })] };
    const preview = await callTool(userId, 'finance_sync', { ...input, dryRun: true });
    expect(preview.structuredContent).toMatchObject({ added: 1, updated: 1 });
    const result = await callTool(userId, 'finance_sync', input);
    expect(result.structuredContent).toMatchObject({ added: 1, updated: 1 });

    // The older writer re-pushing its copy must not create a third row.
    for (const dryRun of [true, false]) {
      const repush = await callTool(userId, 'finance_transactions_import', {
        transactions: [older],
        dryRun,
      });
      expect(repush.structuredContent).toMatchObject({ created: 0, updated: 0 });
    }
    expect(
      await db
        .selectFrom('app.financeTransactions')
        .select('externalId')
        .where('userId', '=', userId)
        .orderBy('externalId')
        .execute(),
    ).toEqual([{ externalId: 'feed-1' }, { externalId: 'feed-2' }]);
  });

  it('stays duplicate-free when two syncs run at once', async () => {
    const input = { windows, starling: [starlingFeed(), starlingFeed({ feedItemUid: 'feed-2' })] };
    await Promise.all([
      callTool(userId, 'finance_sync', input),
      callTool(userId, 'finance_sync', input),
    ]);
    expect(
      await db
        .selectFrom('app.financeTransactions')
        .select('id')
        .where('userId', '=', userId)
        .execute(),
    ).toHaveLength(2);
  });

  it('links unambiguous transfers without rewriting annotations', async () => {
    const result = await callTool(userId, 'finance_sync', {
      windows,
      starling: [
        starlingFeed({ feedItemUid: 'transfer-a', merchant: 'Synth Transfer', amount: 10 }),
      ],
      plaid: {
        accounts: [{ account_id: 'p-account', name: 'Card', mask: '4242' }],
        transactions: [
          {
            account_id: 'p-account',
            transaction_id: 'transfer-b',
            date: '2026-01-02',
            name: 'Synth Transfer',
            amount: 10,
            iso_currency_code: 'USD',
          },
        ],
      },
    });
    expect(result.structuredContent).toMatchObject({ added: 2, linked: [expect.any(String)] });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'counterpartId'])
      .where('userId', '=', userId)
      .orderBy(sql`external_id`)
      .execute();
    expect(rows).toHaveLength(2);
    expect(rows[0].counterpartId).toBe(rows[1].id);
    expect(rows[1].counterpartId).toBe(rows[0].id);
  });

  it('leaves ambiguous transfer candidates unlinked', async () => {
    const result = await callTool(userId, 'finance_sync', {
      windows,
      starling: [
        starlingFeed({ feedItemUid: 'transfer-a', merchant: 'Synth Transfer', amount: 10 }),
        starlingFeed({ feedItemUid: 'transfer-b', merchant: 'Synth Transfer', amount: 10 }),
      ],
      plaid: {
        accounts: [{ account_id: 'p-account', name: 'Card', mask: '4242' }],
        transactions: ['transfer-c'].map((transaction_id) => ({
          account_id: 'p-account',
          transaction_id,
          date: '2026-01-02',
          name: 'Synth Transfer',
          amount: 10,
          iso_currency_code: 'USD',
        })),
      },
    });
    expect(result.structuredContent).toMatchObject({ added: 3, linked: [] });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select('counterpartId')
      .where('userId', '=', userId)
      .execute();
    expect(rows).toEqual(Array.from({ length: 3 }, () => ({ counterpartId: null })));
  });
});

describe('finance_sync posted rows the bank no longer stands behind', () => {
  const rows = () =>
    db
      .selectFrom('app.financeTransactions')
      .select(['externalId', 'pending', 'excluded', 'amount'])
      .where('userId', '=', userId)
      .orderBy('externalId')
      .execute();
  // What the CLI sends last, once every batch has landed.
  const checkStarling = (
    check: Partial<{ accounts: string[]; present_ids: string[]; ended: unknown[] }> = {},
    options: Record<string, unknown> = {},
  ) =>
    callTool(userId, 'finance_sync', {
      windows,
      bank_check: { starling: { accounts: ['bank-a'], present_ids: [], ended: [], ...check } },
      ...options,
    });
  const seedImport = (
    row: { postedOn: string; source?: string; externalId?: string } & Record<string, unknown>,
  ) =>
    seedTransactions(userId, [
      {
        accountId: checkingId,
        amount: -4,
        description: 'Old import',
        source: 'starling',
        externalId: 'sheet:old',
        ...row,
      },
    ]);

  it('names a posted Starling row the bank now says was reversed, and leaves it alone', async () => {
    await callTool(userId, 'finance_sync', { windows, starling: [starlingFeed()] });
    const ended = [{ id: 'feed-1', status: 'REVERSED' }];
    const first = await checkStarling({ present_ids: ['feed-1'], ended });
    expect(first.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('Starling now says REVERSED: posted 2026-01-02')],
    });
    // Until someone acts, every run says so again.
    const second = await checkStarling({ present_ids: ['feed-1'], ended });
    expect(second.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('now says REVERSED')],
    });
    expect(await rows()).toMatchObject([{ externalId: 'feed-1', pending: false, excluded: false }]);
  });

  it('names a posted row the bank does not list, and says nothing when it does', async () => {
    await callTool(userId, 'finance_sync', { windows, starling: [starlingFeed()] });
    const quiet = await checkStarling({ present_ids: ['feed-1'] });
    expect(quiet.structuredContent).toMatchObject({ warnings: [] });
    const gone = await checkStarling({ present_ids: ['feed-other'] });
    expect(gone.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('Starling does not list posted 2026-01-02')],
    });
    expect(await rows()).toMatchObject([{ externalId: 'feed-1', pending: false, excluded: false }]);
  });

  it('names an import that never matched a bank item, but not rows from another source', async () => {
    await seedImport({ postedOn: '2026-01-03' });
    await seedImport({
      postedOn: '2026-01-03',
      source: 'copilot-money',
      externalId: 'sheet:plug',
      description: 'Balance normalization',
      amount: 6.09,
    });
    const result = await checkStarling({ present_ids: ['feed-other'] });
    expect(result.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('Old import')],
    });
    expect(result.structuredContent?.['warnings']).toHaveLength(1);
  });

  it('leaves out rows the pull cannot speak for', async () => {
    await seedImport({ postedOn: '2026-01-01', externalId: 'sheet:edge-start' });
    await seedImport({ postedOn: '2026-01-05', externalId: 'sheet:edge-end' });
    await seedImport({ postedOn: '2026-01-03', externalId: 'sheet:pending', pending: true });
    await seedImport({ postedOn: '2026-01-03', externalId: 'sheet:excluded', excluded: true });
    await seedImport({ postedOn: '2026-01-03', externalId: 'feed-9:round-up' });
    expect((await checkStarling()).structuredContent).toMatchObject({ warnings: [] });
    // An account that wasn't read in full proves nothing, so a row on it is never named.
    await seedImport({ postedOn: '2026-01-03', externalId: 'sheet:unread' });
    expect((await checkStarling({ accounts: [] })).structuredContent).toMatchObject({
      warnings: [],
    });
    expect((await checkStarling({ accounts: ['bank-a'] })).structuredContent).toMatchObject({
      warnings: [expect.stringContaining('Old import')],
    });
  });

  it('checks nothing on a dry run', async () => {
    await seedImport({ postedOn: '2026-01-03' });
    const result = await checkStarling({}, { dryRun: true });
    expect(result.structuredContent).toMatchObject({ warnings: [] });
  });

  it('names a posted Plaid row the bank stopped listing', async () => {
    await plaidSync([{ transaction_id: 'p-stays' }, { transaction_id: 'p-vanishes', amount: 9 }]);
    const check = (presentIds: string[]) =>
      callTool(userId, 'finance_sync', {
        windows,
        bank_check: {
          plaid: [
            {
              since: '2026-01-01',
              accounts: [{ account_id: 'p-account', mask: '4242' }],
              present_ids: presentIds,
            },
          ],
        },
      });
    expect((await check(['p-stays', 'p-vanishes'])).structuredContent).toMatchObject({
      warnings: [],
    });
    const result = await check(['p-stays']);
    expect(result.structuredContent).toMatchObject({
      warnings: [expect.stringContaining('Plaid does not list posted 2026-01-03')],
    });
    expect(await rows()).toMatchObject([
      { externalId: 'p-stays', excluded: false },
      { externalId: 'p-vanishes', excluded: false },
    ]);
  });

  it('lists the first few and counts the rest', async () => {
    for (let index = 0; index < 13; index += 1) {
      await seedImport({
        postedOn: '2026-01-03',
        externalId: `sheet:many-${index}`,
        amount: -index - 1,
      });
    }
    const result = await checkStarling({ present_ids: ['feed-other'] });
    expect(result.structuredContent?.['warnings']).toHaveLength(11);
    expect(result.structuredContent).toHaveProperty(
      ['warnings', 10],
      '...and 3 more posted rows the bank does not list for Starling.',
    );
  });
});
