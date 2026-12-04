import { spawnSync } from 'node:child_process';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { beforeEach, describe, expect, vi } from 'vitest';
import { z } from 'zod';

import {
  emptySyncResponse,
  fakePlaid,
  fakeStarling,
  readSyncState,
  stubPlaidCredentials,
  stubStarlingCredentials,
  stubWealthFetch,
  wealthTest as it,
  writeSyncState,
} from './test/wealth-fixtures';

describe('wealth sync client', () => {
  it.for(['NOT_READY', 'INITIAL_UPDATE_COMPLETE'])(
    'keeps the whole window open while Plaid says %s',
    async (loadingStatus, { home }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
      stubPlaidCredentials();
      let status = loadingStatus;
      const windows: unknown[] = [];
      const { calls } = stubWealthFetch(
        {
          finance_sync: (args) => {
            windows.push(args.windows);
            return {
              ...emptySyncResponse,
              by_source: { Plaid: 1 },
              watermarks: { starling_max: null, plaid_max: '2026-01-04' },
            };
          },
        },
        fakePlaid({
          accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
          pages: [[{ transaction_id: 'p-1', account_id: 'account-p' }]],
          status: () => status,
        }),
      );
      const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      expect(await sync()).toBe(0);
      expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
        warnings: expect.arrayContaining([expect.stringContaining('still loading')]),
      });
      // A row missing from a partial pull mustn't count as cancelled.
      expect(calls[0].arguments.plaid).not.toHaveProperty('present_ids');
      expect(await readSyncState(home)).not.toHaveProperty('plaid_max');
      status = 'HISTORICAL_UPDATE_COMPLETE';
      expect(await sync()).toBe(0);
      expect(windows.at(-1)).toMatchObject({ plaid_since: '2024-01-06' });
      expect(await readSyncState(home)).toMatchObject({ plaid_max: '2026-01-04' });
    },
  );

  it('never splits rows that could match the same stored row across batches', async ({
    home: _home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubPlaidCredentials();
    const rows = Array.from({ length: 1500 }, (_, index) => ({
      transaction_id: `p-${index}`,
      account_id: 'account-p',
      // Pairs of equal amounts, 750 rows apart in the order Plaid sends them.
      amount: index % 750,
    }));
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakePlaid({
        accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
        pages: [rows.slice(0, 500), rows.slice(500, 1000), rows.slice(1000)],
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(0);
    const chunks = calls.flatMap((call) => {
      const plaid = z
        .object({ transactions: z.array(z.looseObject({ amount: z.number() })) })
        .optional()
        .parse(call.arguments.plaid);
      return plaid ? [plaid.transactions] : [];
    });
    expect(chunks.map((chunk) => chunk.length)).toEqual([1000, 500]);
    const amounts = chunks.map((chunk) => new Set(chunk.map((row) => row.amount)));
    expect([...amounts[0]].filter((amount) => amounts[1].has(amount))).toEqual([]);
  });

  it('syncs the other banks when one needs you to sign in again', async ({ home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubPlaidCredentials();
    vi.stubEnv('PLAID_ACCESS_TOKEN', undefined);
    const bank = (name: string) => ({
      itemId: `item-${name}`,
      accessToken: `fixture-access-${name}`,
      environment: 'sandbox',
      institution: `${name} bank`,
      accountIds: [`account-${name}`],
    });
    await writeFile(
      join(home, 'plaid_items.json'),
      JSON.stringify([bank('broken'), bank('working')]),
    );
    const working = fakePlaid({
      accounts: [{ account_id: 'account-working', name: 'Card', mask: '4242' }],
      pages: [[{ transaction_id: 'p-1', account_id: 'account-working' }]],
    });
    const { calls } = stubWealthFetch(
      {
        finance_sync: (args) => ({
          ...emptySyncResponse,
          by_source: 'plaid' in args ? { Plaid: 1 } : {},
          watermarks: {
            starling_max: null,
            plaid_max: 'plaid' in args ? '2026-01-04' : null,
          },
        }),
      },
      (url, init) =>
        String(init?.body).includes('fixture-access-broken')
          ? Response.json({ error_code: 'ITEM_LOGIN_REQUIRED' }, { status: 400 })
          : working(url, init),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(1);
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      ok: false,
      warnings: expect.arrayContaining([
        expect.stringContaining('hominem plaid auth --repair item-broken'),
      ]),
    });
    expect(calls[0].arguments).toMatchObject({
      plaid: {
        // The unread bank's accounts are still known, so its Hominem links aren't borrowed.
        known_account_ids: ['account-broken', 'account-working'],
        transactions: [{ transaction_id: 'p-1' }],
      },
    });
    expect(await readSyncState(home)).toMatchObject({
      plaid_items: { 'item-working': '2026-01-04' },
    });
    expect(await readSyncState(home)).not.toHaveProperty(['plaid_items', 'item-broken']);
  });

  it('trusts no last four digits while an unread bank has none on record', async ({ home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubPlaidCredentials();
    await writeFile(
      join(home, 'plaid_items.json'),
      JSON.stringify([
        { itemId: 'item-new', accessToken: 'fixture-access-new', environment: 'sandbox' },
      ]),
    );
    const working = fakePlaid({
      accounts: [{ account_id: 'account-new', name: 'Card', mask: '4242' }],
      pages: [[{ transaction_id: 'p-1', account_id: 'account-new' }]],
    });
    // The bank from the env file has never been remembered, and it's down.
    const { calls } = stubWealthFetch({ finance_sync: () => emptySyncResponse }, (url, init) =>
      String(init?.body).includes('"fixture-plaid-access"')
        ? Response.json({ error_code: 'INSTITUTION_DOWN' }, { status: 400 })
        : working(url, init),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(1);
    expect(calls[0].arguments).toMatchObject({ plaid: { shared_masks: ['4242'] } });
  });

  it('fails and names the fix when no row has an account to go to', async ({ home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubPlaidCredentials();
    stubWealthFetch(
      {
        finance_sync: () => ({
          ...emptySyncResponse,
          held: [{ source: 'Plaid', date: '2026-01-03' }],
        }),
      },
      fakePlaid({
        accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
        pages: [[{ transaction_id: 'p-1', account_id: 'account-p' }]],
      }),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(1);
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      ok: false,
      warnings: expect.arrayContaining([
        expect.stringContaining('Nothing was saved: none of the 1 transaction(s)'),
      ]),
    });
    // Starling isn't set up here, so it gets no checkpoint.
    expect(await readSyncState(home)).not.toHaveProperty('starling_max');
  });

  it('sends raw provider transactions to the owner-scoped service and keeps held rows retryable', async ({
    home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    stubPlaidCredentials();
    const { calls } = stubWealthFetch(
      {
        finance_balances: () => ({ accounts: [] }),
        finance_sync: (args) => {
          const hasStarling = 'starling' in args;
          const hasPlaid = 'plaid' in args;
          return {
            ok: true,
            added: hasPlaid ? 2 : 0,
            updated: 0,
            by_source: hasPlaid ? { Plaid: 2 } : {},
            held: hasStarling
              ? [{ source: 'Starling API', date: '2026-01-03', externalId: 'feed-1' }]
              : [],
            new_labels: [],
            unmapped: [],
            linked: [],
            rejected: [],
            watermarks: {
              starling_max: hasStarling ? '2026-01-03' : null,
              plaid_max: hasPlaid ? '2026-01-04' : null,
            },
            warnings: [],
          };
        },
      },
      fakeStarling({
        accounts: [
          {
            accountUid: 'bank-a',
            defaultCategory: 'main',
            currency: 'USD',
            createdAt: '2025-01-06T09:00:00.000Z',
          },
        ],
        feedItems: [
          {
            feedItemUid: 'feed-1',
            transactionTime: '2026-01-03T10:00:00Z',
            counterPartyName: 'Synthetic',
            amount: { minorUnits: 500, currency: 'USD' },
            direction: 'OUT',
            status: 'SETTLED',
          },
        ],
      }),
      fakePlaid({
        accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
        pages: [
          [{ transaction_id: 'p-1', account_id: 'account-p' }],
          [{ transaction_id: 'p-2', account_id: 'account-p' }],
        ],
      }),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(0);
    // Two Starling-or-Plaid batches, the transfer link, then the balance check.
    expect(calls).toHaveLength(4);
    expect(calls[0].arguments).toMatchObject({
      starling: [{ accountUid: 'bank-a', feedItems: [{ feedItemUid: 'feed-1' }] }],
      windows: { starling_since: '2025-01-06', plaid_since: '2024-01-06', until: '2026-01-05' },
      linkTransfers: false,
    });
    expect(calls[1].arguments).toMatchObject({
      plaid: {
        present_ids: ['p-1', 'p-2'],
        transactions: [{ transaction_id: 'p-1' }, { transaction_id: 'p-2' }],
      },
      linkTransfers: false,
    });
    expect(calls[2].arguments).toMatchObject({
      windows: { until: '2026-01-05' },
      linkTransfers: true,
    });
    expect(JSON.stringify(calls)).not.toContain('fixture-starling-secret');
    expect(JSON.stringify(calls)).not.toContain('fixture-plaid-secret');
    expect(JSON.stringify(calls)).not.toContain('fixture-plaid-access');
    const envelope = JSON.parse(String(output.mock.calls[0][0]));
    expect(envelope).toMatchObject({
      ok: true,
      added: 2,
      held: [{ source: 'Starling API', externalId: 'feed-1' }],
      warnings: [
        expect.stringContaining('Run `hominem finance link`'),
        expect.stringContaining('checkpoint was retained or rewound'),
      ],
      run_id: expect.any(Number),
    });
    const files = await readdir(join(home, 'wealth'));
    const stateFile = files.find((file) => file.startsWith('sync-'))!;
    const state = JSON.parse(await readFile(join(home, 'wealth', stateFile), 'utf8'));
    expect(state).toEqual({
      starling_max: '2025-01-06',
      plaid_max: '2026-01-04',
      plaid_items: { env: '2026-01-04' },
    });
    const logFile = files.find((file) => file.startsWith('runs-'))!;
    const log = await readFile(join(home, 'wealth', logFile), 'utf8');
    expect(log).not.toContain('fixture-');
    expect(JSON.parse(log)).toMatchObject({ run_id: envelope.run_id, ok: true, held: 1 });
    const pendingFile = files.find((file) => file.startsWith('pending_unmapped-'))!;
    const pendingPath = join(home, 'wealth', pendingFile);
    expect(JSON.parse(await readFile(pendingPath, 'utf8'))).toEqual([
      expect.objectContaining({ source: 'Starling API', externalId: 'feed-1' }),
    ]);
    expect(await sync()).toBe(0);
    expect(JSON.parse(await readFile(pendingPath, 'utf8'))).toHaveLength(1);
    expect((await stat(pendingPath)).mode & 0o777).toBe(0o600);
    // Rows stuck on hold don't drag the checkpoint further back each run.
    expect(JSON.parse(await readFile(join(home, 'wealth', stateFile), 'utf8'))).toMatchObject({
      starling_max: '2025-01-06',
    });
  });

  it('syncs only Starling with --bank, through today, with an account’s feeds batched together', async ({
    home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
    stubStarlingCredentials();
    stubPlaidCredentials();
    const windows: string[] = [];
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        savingsGoals: [{ savingsGoalUid: 'goal-1', name: 'Space' }],
        onRequest: (url) => {
          const from = url.searchParams.get('minTransactionTimestamp');
          if (from) windows.push(`${from} ${url.searchParams.get('maxTransactionTimestamp')}`);
        },
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await writeSyncState(home, { starling_max: '2026-02-18', plaid_max: '2026-01-01' });
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling' })).toBe(0);
    expect(windows).toEqual([
      '2026-02-04T00:00:00+00:00 2026-02-20T23:59:59.999+00:00',
      '2026-02-04T00:00:00+00:00 2026-02-20T23:59:59.999+00:00',
    ]);
    // One batch, the transfer link, then the balance check.
    expect(calls).toHaveLength(3);
    expect(calls[0].arguments).toMatchObject({
      starling: [{ space: null }, { space: 'Space' }],
    });
    expect(calls.map((call) => Object.keys(call.arguments))).not.toContainEqual(
      expect.arrayContaining(['plaid']),
    );
    expect(await readSyncState(home)).toEqual({
      starling_max: '2026-02-18',
      plaid_max: '2026-01-01',
    });
  });

  it('splits a range longer than Starling allows and keeps one feed per category', async ({
    home: _home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    const windows: string[] = [];
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        onRequest: (url) => {
          const from = url.searchParams.get('minTransactionTimestamp');
          if (from) windows.push(`${from} ${url.searchParams.get('maxTransactionTimestamp')}`);
        },
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling', from: '2024-01-01' })).toBe(0);
    expect(windows).toEqual([
      '2024-01-01T00:00:00+00:00 2024-12-30T23:59:59.999+00:00',
      '2024-12-31T00:00:00+00:00 2025-12-30T23:59:59.999+00:00',
      '2025-12-31T00:00:00+00:00 2026-01-05T23:59:59.999+00:00',
    ]);
    expect(calls[0].arguments.starling).toMatchObject([{ feedItems: [{}, {}, {}] }]);
  });

  it('reads each account back to the day it opened on a first sync', async ({ home: _home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    const windows: Array<[string, string]> = [];
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [
          {
            accountUid: 'bank-a',
            defaultCategory: 'main',
            currency: 'GBP',
            createdAt: '2019-03-04T10:00:00.000Z',
          },
        ],
        feedItems: [{ feedItemUid: 'feed-1' }],
        onRequest: (url) => {
          const from = url.searchParams.get('minTransactionTimestamp');
          const to = url.searchParams.get('maxTransactionTimestamp');
          if (from && to) windows.push([from, to]);
        },
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling' })).toBe(0);
    expect(windows[0][0]).toBe('2019-03-04T00:00:00+00:00');
    expect(windows.at(-1)?.[1]).toBe('2026-01-05T23:59:59.999+00:00');
    // Starling refuses a range of more than a year, so no window may be longer.
    for (const [from, to] of windows) {
      expect(Date.parse(to) - Date.parse(from)).toBeLessThanOrEqual(365 * 86_400_000);
    }
    expect(calls[0].arguments).toMatchObject({ windows: { starling_since: '2019-03-04' } });
  });

  it('starts at Starling’s first year when an account does not say when it opened', async ({
    home: _home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling' })).toBe(0);
    expect(calls[0].arguments).toMatchObject({ windows: { starling_since: '2014-01-01' } });
  });

  it('reads spending spaces as well as savings spaces', async ({ home: _home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
    stubStarlingCredentials();
    const paths: string[] = [];
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        savingsGoals: [{ savingsGoalUid: 'goal-1', name: 'Holiday' }],
        spendingSpaces: [{ spaceUid: 'kite-1', name: 'Kite card' }],
        onRequest: (url) => paths.push(url.pathname),
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling', from: '2026-02-01' })).toBe(0);
    expect(paths).toContain('/api/v2/account/bank-a/spaces');
    expect(paths.some((path) => path.includes('/category/kite-1/transactions-between'))).toBe(true);
    expect(calls[0].arguments).toMatchObject({
      starling: [{ space: null }, { space: 'Holiday' }, { space: 'Kite card' }],
    });
  });

  it('adds the debit for each round-up, once, on the main feed only', async ({ home: _home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
    stubStarlingCredentials();
    const purchase = (feedItemUid: string, status: string, minorUnits?: number) => ({
      feedItemUid,
      status,
      transactionTime: '2026-02-10T09:00:00.000Z',
      direction: 'OUT',
      amount: { currency: 'GBP', minorUnits: 350 },
      ...(minorUnits
        ? { roundUp: { goalCategoryUid: 'goal-1', amount: { currency: 'GBP', minorUnits } } }
        : {}),
    });
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [
          purchase('settled-1', 'SETTLED', 50),
          purchase('pending-1', 'PENDING', 25),
          purchase('reversed-1', 'REVERSED', 5),
          purchase('declined-1', 'DECLINED', 40),
          purchase('plain-1', 'SETTLED'),
        ],
        savingsGoals: [{ savingsGoalUid: 'goal-1', name: 'Holiday' }],
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling', from: '2026-02-01' })).toBe(0);
    const sentFeeds = z.array(
      z.object({
        space: z.string().nullable(),
        feedItems: z.array(
          z.looseObject({ feedItemUid: z.string(), amount: z.object({ minorUnits: z.number() }) }),
        ),
      }),
    );
    const feeds = calls.flatMap((call) => sentFeeds.parse(call.arguments.starling ?? []));
    const roundUps = (space: string | null) =>
      feeds
        .filter((feed) => feed.space === space)
        .flatMap((feed) => feed.feedItems)
        .filter((item) => item.feedItemUid.endsWith(':round-up'));
    // Settled, pending and reversed purchases each moved their round-up out of the account;
    // a declined purchase moved nothing.
    expect(roundUps(null).map((item) => [item.feedItemUid, item.amount.minorUnits])).toEqual([
      ['settled-1:round-up', 50],
      ['pending-1:round-up', 25],
      ['reversed-1:round-up', 5],
    ]);
    expect(roundUps(null)[0]).toMatchObject({
      direction: 'OUT',
      status: 'SETTLED',
      source: 'INTERNAL_TRANSFER',
      transactionTime: '2026-02-10T09:00:00.000Z',
    });
    // The savings space already shows its credits, so nothing is added there.
    expect(roundUps('Holiday')).toEqual([]);
  });

  describe('when a round-up’s savings space is not read', () => {
    const roundUpPurchase = (goalCategoryUid: string) => ({
      feedItemUid: 'purchase-1',
      status: 'SETTLED',
      transactionTime: '2026-02-10T09:00:00.000Z',
      direction: 'OUT',
      amount: { currency: 'GBP', minorUnits: 350 },
      roundUp: { goalCategoryUid, amount: { currency: 'GBP', minorUnits: 50 } },
    });
    const mainFeedIds = (calls: Array<{ arguments: Record<string, unknown> }>) =>
      calls
        .flatMap((call) =>
          z
            .array(
              z.object({
                space: z.string().nullable(),
                feedItems: z.array(z.looseObject({ feedItemUid: z.string() })),
              }),
            )
            .parse(call.arguments.starling ?? []),
        )
        .filter((feed) => feed.space === null)
        .flatMap((feed) => feed.feedItems.map((item) => item.feedItemUid));

    it('holds the debit and warns when the spaces cannot be read', async ({ home }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      const { calls } = stubWealthFetch(
        {
          finance_sync: () => ({
            ...emptySyncResponse,
            watermarks: { starling_max: '2026-02-10', plaid_max: null },
          }),
          finance_balances: () => ({ accounts: [] }),
        },
        fakeStarling({
          accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
          feedItems: [roundUpPurchase('goal-1')],
          failSpaces: 403,
        }),
      );
      const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await writeSyncState(home, { starling_max: '2026-02-01' });
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      await sync({ bank: 'starling' });
      // The purchase goes up; its round-up debit waits, or the total would read low.
      expect(mainFeedIds(calls)).toEqual(['purchase-1']);
      expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
        warnings: expect.arrayContaining([
          expect.stringContaining('Starling spaces could not be read'),
          expect.stringContaining('1 round-up(s) on bank-a were not added'),
        ]),
      });
      // So the next run reads this window again and adds the pair.
      expect(await readSyncState(home)).toMatchObject({ starling_max: '2026-02-01' });
    });

    it('holds the debit for a space Starling no longer lists', async ({ home: _home }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      const { calls } = stubWealthFetch(
        { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
        fakeStarling({
          accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
          feedItems: [roundUpPurchase('closed-goal')],
          savingsGoals: [{ savingsGoalUid: 'goal-1', name: 'Holiday' }],
        }),
      );
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      await sync({ bank: 'starling', from: '2026-02-01' });
      expect(mainFeedIds(calls)).toEqual(['purchase-1']);
    });
  });

  describe('the check of stored rows against the bank', () => {
    const listed = (feedItemUid: string, status: string) => ({
      feedItemUid,
      status,
      transactionTime: '2026-02-10T09:00:00.000Z',
      direction: 'OUT',
      amount: { currency: 'GBP', minorUnits: 350 },
    });
    const starlingAccounts = [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }];
    const checks = (calls: Array<{ name: string; arguments: Record<string, unknown> }>) =>
      calls.filter(
        (call) => call.name === 'finance_sync' && call.arguments.bank_check !== undefined,
      );

    it('sends what Starling listed once, with the last call, after every batch', async ({
      home: _home,
    }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      const { calls } = stubWealthFetch(
        { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
        fakeStarling({
          accounts: starlingAccounts,
          feedItems: [
            listed('ok-1', 'SETTLED'),
            listed('declined-1', 'DECLINED'),
            listed('reversed-1', 'REVERSED'),
          ],
        }),
      );
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      await sync({ bank: 'starling', from: '2026-02-01' });
      const sent = checks(calls);
      expect(sent).toHaveLength(1);
      expect(sent[0].arguments).toMatchObject({
        linkTransfers: true,
        bank_check: {
          starling: {
            accounts: ['bank-a'],
            present_ids: expect.arrayContaining(['ok-1', 'declined-1', 'reversed-1']),
            ended: [
              { id: 'declined-1', status: 'DECLINED' },
              { id: 'reversed-1', status: 'REVERSED' },
            ],
          },
        },
      });
      // The batches that carry rows come before it, so nothing is checked while rows still land.
      expect(calls.indexOf(sent[0])).toBeGreaterThan(0);
      expect(
        calls
          .slice(0, calls.indexOf(sent[0]))
          .every((call) => call.arguments.bank_check === undefined),
      ).toBe(true);
    });

    it('leaves an account out when its spaces could not be read', async ({ home: _home }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      const { calls } = stubWealthFetch(
        { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
        fakeStarling({
          accounts: starlingAccounts,
          feedItems: [listed('ok-1', 'SETTLED')],
          failSpaces: 403,
        }),
      );
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      await sync({ bank: 'starling', from: '2026-02-01' });
      // A row in a space we could not read would look as if the bank had dropped it.
      expect(checks(calls)).toHaveLength(0);
    });

    it.for([
      ['HISTORICAL_UPDATE_COMPLETE', true],
      ['NOT_READY', false],
    ] as const)(
      'sends the whole Plaid pull only when its history is complete (%s)',
      async ([status, expected], { home: _home }) => {
        vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
        stubPlaidCredentials();
        const { calls } = stubWealthFetch(
          { finance_sync: () => emptySyncResponse },
          fakePlaid({
            accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
            pages: [[{ transaction_id: 'p-1', account_id: 'account-p' }]],
            status: () => status,
          }),
        );
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.resetModules();
        const { sync } = await import('./wealth.js');
        await sync();
        const sent = checks(calls);
        // While history loads, a missing row proves nothing, so nothing is sent.
        expect(sent).toHaveLength(expected ? 1 : 0);
        if (expected) {
          expect(sent[0].arguments).toMatchObject({
            bank_check: {
              plaid: [
                {
                  accounts: [{ account_id: 'account-p', mask: '4242' }],
                  present_ids: ['p-1'],
                },
              ],
            },
          });
        }
      },
    );

    it('sends nothing on a dry run', async ({ home: _home }) => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      const { calls } = stubWealthFetch(
        { finance_sync: () => emptySyncResponse },
        fakeStarling({ accounts: starlingAccounts, feedItems: [listed('ok-1', 'SETTLED')] }),
      );
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      await sync({ bank: 'starling', from: '2026-02-01', dryRun: true });
      expect(checks(calls)).toHaveLength(0);
    });
  });

  describe('the check against Starling’s own balances', () => {
    const run = async (
      balances: () => unknown,
      options?: { failSpaces?: number },
    ): Promise<{ exit: number; warnings: string[] }> => {
      vi.stubEnv('WEALTH_SYNC_TODAY', '2026-02-20');
      stubStarlingCredentials();
      stubWealthFetch(
        { finance_sync: () => emptySyncResponse, finance_balances: balances },
        fakeStarling({
          accounts: [
            { accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP', name: 'Current' },
          ],
          balance: { clearedBalance: { minorUnits: 12000 } },
          ...options,
        }),
      );
      const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.resetModules();
      const { sync } = await import('./wealth.js');
      const exit = await sync({ bank: 'starling', from: '2026-02-01' });
      const { warnings } = z
        .object({ warnings: z.array(z.string()) })
        .parse(JSON.parse(String(output.mock.calls[0][0])));
      return { exit, warnings };
    };

    it('warns, with how much and which way, when the ledger is off', async ({ home: _home }) => {
      const { exit, warnings } = await run(() => ({
        accounts: [
          { name: 'Current', currency: 'GBP', difference: -0.5 },
          { name: 'Joint', currency: 'GBP', difference: 12.34 },
        ],
      }));
      expect(exit).toBe(0);
      expect(warnings).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            'Starling Current: Hominem holds GBP 0.50 less than Starling says',
          ),
          expect.stringContaining(
            'Starling Joint: Hominem holds GBP 12.34 more than Starling says',
          ),
        ]),
      );
    });

    it('stays quiet when every account matches or was not compared', async ({ home: _home }) => {
      const { warnings } = await run(() => ({
        accounts: [
          { name: 'Current', currency: 'GBP', difference: 0 },
          { name: 'Joint', currency: 'GBP', difference: null },
        ],
      }));
      expect(warnings.filter((warning) => warning.includes('Starling'))).toEqual([]);
    });

    it('says when the spaces could not be read, rather than comparing part of the money', async ({
      home: _home,
    }) => {
      const { warnings } = await run(() => ({ accounts: [] }), { failSpaces: 403 });
      expect(warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('spaces unavailable for Current')]),
      );
    });

    it('is a warning, never a failed sync, when the check itself breaks', async ({
      home: _home,
    }) => {
      const { exit, warnings } = await run(() => {
        throw new Error('server down');
      });
      expect(exit).toBe(0);
      expect(warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('were not compared to Starling')]),
      );
    });
  });

  it('keeps syncing Plaid when Starling cannot be read, and keeps its checkpoint', async ({
    home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    stubPlaidCredentials();
    const { calls } = stubWealthFetch(
      {
        finance_sync: () => ({
          ...emptySyncResponse,
          by_source: { Plaid: 1 },
          watermarks: { starling_max: null, plaid_max: '2026-01-04' },
        }),
      },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        failWith: 403,
      }),
      fakePlaid({
        accounts: [{ account_id: 'account-p', name: 'Card', mask: '4242' }],
        pages: [[{ transaction_id: 'p-1', account_id: 'account-p' }]],
      }),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await writeSyncState(home, { starling_max: '2026-01-01' });
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync()).toBe(1);
    // The bank that answered still went through.
    expect(calls).toHaveLength(2);
    expect(calls[0].arguments).toMatchObject({
      plaid: { transactions: [{ transaction_id: 'p-1' }] },
    });
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      ok: false,
      warnings: expect.arrayContaining([expect.stringContaining('Starling could not be read')]),
    });
    // Nothing was read, so the checkpoint stays where it was.
    expect(await readSyncState(home)).toMatchObject({
      starling_max: '2026-01-01',
      plaid_max: '2026-01-04',
    });
  });

  it('keeps the checkpoint on the UTC day when a UK-dated row is a day ahead', async ({ home }) => {
    // 23:30 UTC on 1 July is 00:30 BST on 2 July, and the server dates the row 2 July.
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-07-01');
    stubStarlingCredentials();
    stubWealthFetch(
      {
        finance_sync: () => ({
          ...emptySyncResponse,
          watermarks: { starling_max: '2026-07-02', plaid_max: null },
        }),
      },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-late' }],
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling' })).toBe(0);
    expect(await readSyncState(home)).toMatchObject({ starling_max: '2026-07-01' });
    // Syncing again before UTC midnight must not trip the checkpoint-after-end guard.
    expect(await sync({ bank: 'starling' })).toBe(0);
  });

  it('waits out Starling’s rate limit and carries on instead of dropping the sync', async ({
    home: _home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    const { calls } = stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        rateLimitFirst: 3,
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling', from: '2026-01-01' })).toBe(0);
    expect(calls[0].arguments).toMatchObject({
      starling: [{ feedItems: [{ feedItemUid: 'feed-1' }] }],
    });
  });

  it('waits a second before retrying a rate limit that gives no Retry-After', async ({
    home: _home,
  }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    const asked: number[] = [];
    stubWealthFetch(
      { finance_sync: () => emptySyncResponse, finance_balances: () => ({ accounts: [] }) },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        rateLimitFirst: 1,
        rateLimitRetryAfter: null,
        onRequest: (url) => {
          if (url.pathname === '/api/v2/accounts') asked.push(Date.now());
        },
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling', from: '2026-01-01' })).toBe(0);
    // Two for the rate-limited read, one more for the balance check.
    expect(asked).toHaveLength(3);
    // Asking again at once is what the one-second fallback is there to prevent.
    expect(asked[1] - asked[0]).toBeGreaterThanOrEqual(900);
  });

  it.for([
    [401, 'make a personal access token'],
    [403, 'STARLING_API_TOKEN'],
    [429, 'Wait a few minutes'],
  ] as const)('says how to fix a Starling HTTP %i', async ([status, fix], { home: _home }) => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-01-05');
    stubStarlingCredentials();
    stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        failWith: status,
      }),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    expect(await sync({ bank: 'starling' })).toBe(1);
    const report = String(output.mock.calls[0][0]);
    expect(report).toContain(`HTTP ${status}`);
    expect(report).toContain(fix);
    expect(report).not.toContain('fixture-starling-secret');
  });

  it('ends the window on the UTC day, even when the local date is behind', async ({
    home: _home,
  }) => {
    vi.stubEnv('TZ', 'America/New_York');
    vi.useFakeTimers({ now: new Date('2026-02-21T00:30:00Z'), toFake: ['Date'] });
    stubStarlingCredentials();
    const ends: Array<string | null> = [];
    stubWealthFetch(
      { finance_sync: () => emptySyncResponse },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        onRequest: (url) => {
          const end = url.searchParams.get('maxTransactionTimestamp');
          if (end) ends.push(end);
        },
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { sync } = await import('./wealth.js');
    try {
      expect(await sync({ bank: 'starling' })).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    // A first sync is several windows; the last one is the one that has to reach today.
    expect(ends.at(-1)).toBe('2026-02-21T23:59:59.999+00:00');
  });

  it('sends seed identities and raw live balances to server tools without provider credentials', async ({
    home,
  }) => {
    stubStarlingCredentials();
    vi.stubEnv('WEALTH_SEED_DOCTRINE', join(home, 'doctrine.json'));
    await writeFile(join(home, 'doctrine.json'), JSON.stringify({ version: 1 }));
    const { calls } = stubWealthFetch(
      {
        finance_seed: () => ({
          ok: true,
          doctrine: { status: 'created', fingerprint: 'fixture', ruleCounts: {} },
          accounts: [{ name: 'Current', provider_account_id: 'bank-a', created: true, id: 'id-1' }],
        }),
        finance_balances: () => ({ text: 'Starling balances — fixture' }),
      },
      fakeStarling({
        accounts: [
          {
            accountUid: 'bank-a',
            defaultCategory: 'main',
            currency: 'GBP',
            accountType: 'PRIMARY',
            name: 'Current',
          },
        ],
        balance: { clearedBalance: { minorUnits: 12000 } },
        savingsGoals: [{ name: 'Space', totalSaved: { minorUnits: 3000 } }],
        spendingSpaces: [{ spaceUid: 'kite-1', name: 'Kite card', balance: { minorUnits: 500 } }],
        onRequest: (_url, init) => {
          expect(new Headers(init?.headers).get('authorization')).toBe(
            'Bearer fixture-starling-secret',
          );
        },
      }),
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { seed, balances } = await import('./wealth.js');
    expect(await seed()).toBe(0);
    expect(await balances()).toBe(0);
    expect(calls).toMatchObject([
      {
        name: 'finance_seed',
        arguments: { accounts: [{ accountUid: 'bank-a' }], doctrine: { version: 1 } },
      },
      {
        name: 'finance_balances',
        arguments: {
          accounts: [
            {
              balance: { clearedBalance: { minorUnits: 12000 } },
              // A spending space holds money too, so it's counted with the savings spaces.
              savingsGoalList: [
                { name: 'Space', totalSaved: { minorUnits: 3000 } },
                { savingsGoalUid: 'kite-1', name: 'Kite card', totalSaved: { minorUnits: 500 } },
              ],
              spacesRead: true,
            },
          ],
        },
      },
    ]);
    expect(JSON.stringify(calls)).not.toContain('fixture-starling-secret');
    expect(JSON.parse(String(output.mock.calls[0][0]))).toMatchObject({
      ok: true,
      run_id: expect.any(Number),
      accounts: [{ provider_account_id: 'bank-a' }],
    });
    expect(output.mock.calls[1][0]).toBe('Starling balances — fixture');
  });

  it('rejects an unreadable doctrine before contacting providers', async ({ home }) => {
    vi.stubEnv('WEALTH_SEED_DOCTRINE', join(home, 'missing.json'));
    const { fetchMock } = stubWealthFetch();
    vi.resetModules();
    const { seed } = await import('./wealth.js');
    await expect(seed()).rejects.toThrow('WEALTH_SEED_DOCTRINE could not be read');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prints the JSON failure envelope for a bad flag and exits nonzero', ({ home }) => {
    const result = spawnSync('bun', ['run', 'src/index.ts', 'wealth', 'sync', '--invalid'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { ...process.env, HOMINEM_HOME: home, HOMINEM_AGENT_ENV_FILE: join(home, 'env') },
    });
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      error: expect.stringContaining('Nonexistent flag: --invalid'),
    });
  });
});

describe('wealth report clients', () => {
  beforeEach(() => {
    vi.stubEnv('WEALTH_SYNC_TODAY', '2026-03-10');
  });

  it('sends the local bill snapshot to the brief and keeps the returned one', async ({ home }) => {
    const { calls } = stubWealthFetch({
      finance_wealth_brief: (args) => ({
        ok: true,
        date: args.date,
        sections: { diagnostics: {} },
        silent: false,
        run_id: args.run_id,
        snapshot: { bills: [{ id: 'bill-2' }] },
      }),
    });
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { brief } = await import('./wealth.js');
    expect(await brief()).toBe(0);
    const [snapshotFile] = (await readdir(join(home, 'wealth'))).filter((file) =>
      file.startsWith('morning_brief_bills-'),
    );
    await writeFile(join(home, 'wealth', snapshotFile), '{broken');
    expect(await brief()).toBe(0);
    expect(calls[0].arguments).toMatchObject({
      date: '2026-03-10',
      snapshot: null,
      bills_only: false,
    });
    expect(calls[1].arguments.snapshot).toBeNull();
    const second = JSON.parse(String(output.mock.calls[1][0]));
    expect(second).not.toHaveProperty('snapshot');
    expect(second.sections.diagnostics.source_errors.snapshot_read).toContain('not valid JSON');
    expect(JSON.parse(await readFile(join(home, 'wealth', snapshotFile), 'utf8'))).toEqual({
      bills: [{ id: 'bill-2' }],
    });
  });

  it('passes local look inputs and a live FX rate, and notes a failed rate', async ({ home }) => {
    await writeFile(
      join(home, 'wealth', 'forward_look_inputs.json'),
      JSON.stringify({ balance_floors: { GBP: 100 } }),
    );
    let fxStatus = 200;
    const { calls } = stubWealthFetch(
      { finance_wealth_look: () => ({ ok: true, sections: { diagnostics: { notes: [] } } }) },
      (url) =>
        url.hostname === 'api.frankfurter.dev'
          ? Response.json({ rates: { GBP: 0.8 }, date: '2026-03-09' }, { status: fxStatus })
          : undefined,
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { look } = await import('./wealth.js');
    expect(await look()).toBe(0);
    fxStatus = 503;
    expect(await look()).toBe(0);
    expect(calls[0].arguments).toEqual({
      as_of: '2026-03-10',
      inputs: { balance_floors: { GBP: 100 } },
      fx: {
        rate_usd_to_gbp: 0.8,
        rate_date: '2026-03-09',
        rate_source: 'Frankfurter (ECB reference rate), fetched live',
      },
    });
    expect(calls[1].arguments).not.toHaveProperty('fx');
    expect(JSON.parse(String(output.mock.calls[1][0])).sections.diagnostics.notes).toEqual([
      'fx rate unavailable (HTTP 503)',
    ]);
  });

  it('fails the look run and names a broken or wrong-shaped inputs file', async ({ home }) => {
    const { calls } = stubWealthFetch({
      finance_wealth_look: () => ({ ok: true, sections: { diagnostics: { notes: [] } } }),
    });
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { look } = await import('./wealth.js');
    const path = join(home, 'wealth', 'forward_look_inputs.json');
    for (const [content, reason] of [
      ['{nope', 'is not valid JSON'],
      ['{"salary":{"query":7}}', 'has an unexpected shape (at salary.query)'],
    ]) {
      await writeFile(path, content);
      expect(await look()).toBe(1);
      const printed = JSON.parse(String(output.mock.lastCall?.[0]));
      expect(printed.ok).toBe(false);
      expect(printed.sections.diagnostics.source_errors.inputs).toBe(`${path} ${reason}`);
    }
    expect(calls.every((call) => !('inputs' in call.arguments))).toBe(true);
  });

  it('tells the close report why local files were skipped', async ({ home }) => {
    await writeFile(join(home, 'wealth', 'monthly_close_anchors.json'), '{nope');
    await writeFile(join(home, 'wealth', 'monthly_check_2026-02_data.json'), '{"spending":[]}');
    const { calls } = stubWealthFetch({
      finance_wealth_close: () => ({ md: '# Close\n', calls: 4, message: 'ok' }),
    });
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.resetModules();
    const { close } = await import('./wealth.js');
    expect(await close()).toBe(0);
    expect(calls[0].arguments).toEqual({
      month: '2026-02',
      today: '2026-03-10',
      anchors_error: 'is not valid JSON',
      cache_error: 'has an unexpected shape (at spending)',
    });
  });

  it('keeps integrity running when both providers fail, and names bad local files', async ({
    home,
  }) => {
    stubStarlingCredentials();
    stubPlaidCredentials();
    await writeFile(join(home, 'wealth', 'manual_anchors.json'), '{"Saver":"soon"}');
    await writeFile(join(home, 'wealth', 'cancellation_watches.json'), '{nope');
    const { calls } = stubWealthFetch(
      {
        finance_wealth_integrity: (args) => ({ ok: true, date: args.date, flags: [], info: {} }),
      },
      (url) => {
        if (url.hostname === 'api.starlingbank.com') return new Response('', { status: 503 });
        if (url.hostname !== 'sandbox.plaid.com') return undefined;
        return Response.json(
          {
            error_code: 'ITEM_LOGIN_REQUIRED',
            error_message: 'sign in again, fixture-plaid-access.',
          },
          { status: 400 },
        );
      },
    );
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { integrity } = await import('./wealth.js');
    expect(await integrity()).toBe(1);
    expect(calls[0].arguments).not.toHaveProperty('plaid');
    expect(calls[0].arguments).not.toHaveProperty('starling');
    expect(calls[0].arguments).not.toHaveProperty('manual_anchors');
    const printed = JSON.parse(String(output.mock.lastCall?.[0]));
    expect(printed.ok).toBe(false);
    expect(printed.flags.map((entry: { detail: string }) => entry.detail)).toEqual([
      'skipped: manual_anchors.json has an unexpected shape (at Saver)',
      'skipped: cancellation_watches.json is not valid JSON',
      'Plaid transactions could not be read: Plaid request failed (HTTP 400): ITEM_LOGIN_REQUIRED: sign in again, [redacted].',
      'Starling could not be read: Starling request failed (HTTP 503).',
    ]);
  });

  it('still sends liabilities when only the Plaid transaction pull fails', async ({
    home: _home,
  }) => {
    stubPlaidCredentials();
    const { calls } = stubWealthFetch(
      {
        finance_wealth_integrity: (args) => ({ ok: true, date: args.date, flags: [], info: {} }),
      },
      (url) => {
        if (url.hostname !== 'sandbox.plaid.com') return undefined;
        if (url.pathname !== '/liabilities/get') return new Response('', { status: 500 });
        return Response.json({ accounts: [], liabilities: { credit: [] } });
      },
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { integrity } = await import('./wealth.js');
    expect(await integrity()).toBe(1);
    expect(calls[0].arguments.plaid).toEqual({
      accounts: [],
      transactions: [],
      liabilities: { accounts: [], liabilities: { credit: [] } },
    });
  });

  it('logs a failed run for every command without leaking the token', async ({ home }) => {
    stubStarlingCredentials();
    // Every Hominem tool and Starling call fails.
    stubWealthFetch({}, () => new Response('', { status: 500 }));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const wealth = await import('./wealth.js');
    const names = ['seed', 'balances', 'sync', 'brief', 'look', 'close', 'integrity'] as const;
    // Integrity survives a provider outage, so it's the Hominem call that sinks it here.
    for (const name of names) await expect(wealth[name]()).rejects.toThrow();
    const dir = join(home, 'wealth');
    const log = (await readdir(dir)).find((file) => file.startsWith('runs-'))!;
    const text = await readFile(join(dir, log), 'utf8');
    const entries = text
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(entries.map((entry) => [entry.routine, entry.ok])).toEqual(
      names.map((name) => [name, false]),
    );
    expect(entries.every((entry) => typeof entry.error === 'string')).toBe(true);
    expect(text).not.toContain(process.env.STARLING_API_TOKEN);
  });

  it('closes the previous month from local anchors and cache, and writes WEALTH_CLOSE_OUT', async ({
    home,
  }) => {
    await writeFile(
      join(home, 'wealth', 'monthly_close_anchors.json'),
      JSON.stringify({ anchors: [] }),
    );
    await writeFile(
      join(home, 'wealth', 'monthly_check_2026-02_data.json'),
      JSON.stringify({ spending: { categories: [] } }),
    );
    const out = join(home, 'close.md');
    vi.stubEnv('WEALTH_CLOSE_OUT', out);
    const { calls } = stubWealthFetch({
      finance_wealth_close: () => ({ md: '# Close\n', calls: 4, message: 'ok' }),
    });
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.resetModules();
    const { close } = await import('./wealth.js');
    expect(await close()).toBe(0);
    expect(calls[0].arguments).toEqual({
      month: '2026-02',
      today: '2026-03-10',
      anchors: { anchors: [] },
      cache: { spending: { categories: [] } },
    });
    expect(await readFile(out, 'utf8')).toBe('# Close\n');
    expect(stdout).toHaveBeenCalledWith(`wrote ${out} (4 calls)\n`);
    vi.stubEnv('WEALTH_CLOSE_MONTH', '2026-13');
    expect(await close()).toBe(2);
    expect(calls).toHaveLength(1);
  });

  it('exits non-zero when integrity reports a flag', async ({ home: _home }) => {
    stubWealthFetch({
      finance_wealth_integrity: (args) => ({
        ok: false,
        date: args.date,
        flags: [{ check: 'balance_drift', account: 'Card', detail: 'drift', severity: 'flag' }],
        info: {},
        run_id: args.run_id,
      }),
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { integrity } = await import('./wealth.js');
    expect(await integrity()).toBe(1);
  });

  it('sends local integrity inputs and raw provider reads without provider credentials', async ({
    home,
  }) => {
    stubStarlingCredentials();
    stubPlaidCredentials();
    await writeFile(join(home, 'wealth', 'manual_anchors.json'), JSON.stringify({ Saver: 30 }));
    const { calls } = stubWealthFetch(
      {
        finance_wealth_integrity: (args) => ({
          ok: true,
          date: args.date,
          flags: [],
          info: {},
          run_id: args.run_id,
        }),
      },
      fakeStarling({
        accounts: [{ accountUid: 'bank-a', defaultCategory: 'main', currency: 'GBP' }],
        feedItems: [{ feedItemUid: 'feed-1' }],
        onRequest: (url) => {
          if (url.pathname.includes('/feed/')) {
            expect(url.searchParams.get('minTransactionTimestamp')).toBe(
              '2026-03-02T00:00:00+00:00',
            );
          }
        },
      }),
      fakePlaid({
        accounts: [
          {
            account_id: 'card',
            mask: '4242',
            type: 'credit',
            balances: { current: 10, iso_currency_code: 'USD' },
          },
        ],
        pages: [[{ account_id: 'card', date: '2026-03-01', amount: 5 }]],
        onTransactions: (body) => expect(body.start_date).toBe('2026-02-08'),
      }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.resetModules();
    const { integrity } = await import('./wealth.js');
    expect(await integrity()).toBe(0);
    expect(calls[0].arguments).toMatchObject({
      date: '2026-03-10',
      manual_anchors: { Saver: 30 },
      plaid: {
        accounts: [{ account_id: 'card', balances: { current: 10 } }],
        transactions: [{ account_id: 'card', amount: 5 }],
        transactions_since: '2026-02-08',
        liabilities_skipped: [{ institution: 'Plaid', error: 'Plaid request failed (HTTP 400).' }],
      },
      starling: { feeds: [{ accountUid: 'bank-a', feedItems: [{ feedItemUid: 'feed-1' }] }] },
    });
    expect(calls[0].arguments).not.toHaveProperty('sync_state');
    expect(JSON.stringify(calls)).not.toContain('fixture-');
  });
});
