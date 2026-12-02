import { randomInt } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { asRecord } from './agent/guards.js';
import { applyEnvDefaults } from './env.js';
import { describeError } from './errors.js';
import { writeFileAtomic } from './files.js';
import { getHominemAccessToken } from './hominem-auth.js';
import { HominemMcp } from './hominem.js';
import { HOMINEM_HOME } from './paths.js';
import { bankName, plaidItems, savePlaidItem, type PlaidItem } from './plaid-items.js';
import {
  cancellationWatchesShape,
  closeAnchorsShape,
  closeCacheShape,
  lookInputsShape,
  manualAnchorsShape,
  readLocal,
  readShaped,
} from './wealth-files.js';
import {
  pullPlaidLiabilities,
  pullPlaidTransactions,
  pullStarlingFeeds,
  starlingAccounts,
  starlingBalances,
  WealthProviderError,
} from './wealth-providers.js';
import { accountKey } from './wealth-state.js';

/** How far behind the checkpoint to re-read, for items that settle late. Re-reads are free. */
const OVERLAP_DAYS = 14;
const FIRST_RUN_DAYS = 364;
/** Plaid holds up to two years, which is what `plaid auth` asks it for. */
const PLAID_FIRST_RUN_DAYS = 730;
const BATCH_SIZE = 1000;

/**
 * Cuts rows into server-sized batches without separating rows that share a key. The server can
 * only weigh one bank row against another inside a batch.
 */
function batchByKey<Row>(rows: Row[], key: (row: Row) => string): Row[][] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  const batches: Row[][] = [];
  let batch: Row[] = [];
  for (const group of groups.values()) {
    if (batch.length + group.length > BATCH_SIZE && batch.length) {
      batches.push(batch);
      batch = [];
    }
    for (const row of group) {
      if (batch.length === BATCH_SIZE) {
        batches.push(batch);
        batch = [];
      }
      batch.push(row);
    }
  }
  if (batch.length) batches.push(batch);
  return batches;
}

/** What two bank rows must share to compete for the same stored row. */
function amountKey(...parts: unknown[]): string {
  return JSON.stringify(parts);
}

function plaidTransactionIds(transactions: unknown[]): string[] {
  return transactions.flatMap((entry) => {
    const row = asRecord(entry);
    return [row?.['transaction_id'], row?.['pending_transaction_id']].filter(
      (id): id is string => typeof id === 'string',
    );
  });
}

const stateSchema = z
  .object({
    starling_max: z.iso.date().optional(),
    /** The latest of the per-bank checkpoints below. */
    plaid_max: z.iso.date().optional(),
    plaid_items: z.record(z.string(), z.iso.date()).optional(),
  })
  .strict();

const syncResponseSchema = z.object({
  ok: z.boolean(),
  added: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  by_source: z.record(z.string(), z.number().int().nonnegative()),
  held: z.array(z.object({ source: z.string(), date: z.iso.date() }).passthrough()),
  new_labels: z.array(z.string()),
  unmapped: z.array(z.object({}).passthrough()),
  linked: z.array(z.string()),
  rejected: z.array(z.object({ index: z.number(), reason: z.string() }).passthrough()),
  watermarks: z.object({
    starling_max: z.iso.date().nullable(),
    plaid_max: z.iso.date().nullable(),
  }),
  warnings: z.array(z.string()),
});

const seedResponseSchema = z.object({
  ok: z.boolean(),
  doctrine: z
    .object({
      status: z.enum(['created', 'replaced', 'unchanged']),
      fingerprint: z.string(),
      ruleCounts: z.record(z.string(), z.number().int().nonnegative()),
    })
    .nullable(),
  doctrine_note: z.string().optional(),
  accounts: z.array(
    z.object({
      name: z.string(),
      provider_account_id: z.string(),
      created: z.boolean(),
      id: z.string(),
    }),
  ),
});

export class WealthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WealthError';
  }
}

function minusDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

async function loadState(path: string): Promise<z.infer<typeof stateSchema>> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
    throw error;
  }
  return stateSchema.parse(JSON.parse(raw));
}

async function bankHeld(
  path: string,
  held: z.infer<typeof syncResponseSchema>['held'],
): Promise<void> {
  if (!held.length) return;
  let banked: z.infer<typeof syncResponseSchema>['held'] = [];
  try {
    banked = syncResponseSchema.shape.held.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  const seen = new Set(banked.map((row) => JSON.stringify(row)));
  for (const row of held) {
    const key = JSON.stringify(row);
    if (!seen.has(key)) banked.push(row);
    seen.add(key);
  }
  await writeFileAtomic(path, `${JSON.stringify(banked, null, 2)}\n`);
}

function wealthDir(): string {
  return process.env.HOMINEM_AGENT_WEALTH_DIR ?? join(HOMINEM_HOME, 'wealth');
}

async function logRun(
  key: string,
  entry: Record<string, string | number | boolean>,
): Promise<void> {
  const dir = wealthDir();
  await mkdir(dir, { recursive: true });
  await appendFile(join(dir, `runs-${key}.jsonl`), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
}

export function starlingConfig() {
  const token = process.env.STARLING_API_TOKEN;
  if (!token) throw new WealthError('Set STARLING_API_TOKEN to access Starling.');
  return { token, baseUrl: process.env.STARLING_API_BASE };
}

/** Every connected Plaid bank, each with what it takes to read it. */
export async function plaidBanks() {
  const clientId = process.env.PLAID_CLIENT_ID;
  const secret = process.env.PLAID_SECRET;
  if (!clientId || !secret) return [];
  const environment = process.env.PLAID_ENV ?? 'sandbox';
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new WealthError('PLAID_ENV must be sandbox or production.');
  }
  const baseUrl = process.env.PLAID_API_BASE;
  return (await plaidItems(environment)).map((item) => ({
    item,
    config: { clientId, secret, accessToken: item.accessToken, environment, baseUrl } as const,
  }));
}

/**
 * Every connected account, read this run or remembered from an earlier one. The server uses it so
 * one bank's rows never land on an account that belongs to another.
 */
function connectedAccounts(
  banks: Array<{ item: PlaidItem }>,
  pulls: Array<{ item: PlaidItem; pull: Awaited<ReturnType<typeof pullPlaidTransactions>> }>,
) {
  const ids = new Set<string>();
  const masks: string[] = [];
  // A bank that wasn't read and left nothing behind could end in any digits at all.
  let unknownBank = false;
  for (const { item } of banks) {
    const pulled = pulls.find((entry) => entry.item.itemId === item.itemId)?.pull.accounts;
    unknownBank ||= !pulled && !item.accountIds.length;
    for (const id of pulled?.map((account) => account.account_id) ?? item.accountIds) ids.add(id);
    masks.push(
      ...(pulled?.flatMap((account) => (account.mask ? [account.mask] : [])) ?? item.masks),
    );
  }
  const shared = unknownBank ? masks : masks.filter((mask, index) => masks.indexOf(mask) !== index);
  return { known_account_ids: [...ids], shared_masks: [...new Set(shared)] };
}

/** A provider's complaint about one bank, with the fix when it wants you to sign in again. */
function bankFailure(item: PlaidItem, error: WealthProviderError): string {
  const repair = error.message.includes('ITEM_LOGIN_REQUIRED')
    ? ` Run \`hominem plaid auth --repair ${item.itemId}\`, then sync again.`
    : '';
  return `${bankName(item)} could not be read: ${error.message}${repair}`;
}

type Identified = (userKey: string) => void;

/** Logs a run that blew up, then rethrows so the CLI prints its usual failure. */
async function recorded(
  routine: string,
  run: (identified: Identified) => Promise<number>,
): Promise<number> {
  // Nobody knows whose run this is until sign-in works.
  let key = 'signed-out';
  try {
    return await run((userKey) => (key = userKey));
  } catch (error) {
    // The friendly message only: raw errors can carry things we don't want on disk.
    const entry = { run_id: randomInt(1, 2 ** 48 - 1), ok: false, routine };
    // A log that can't be written mustn't hide why the run failed.
    await logRun(key, { ...entry, error: describeError(error) }).catch(() => undefined);
    throw error;
  }
}

async function runSeed(identified: Identified): Promise<number> {
  applyEnvDefaults();
  let doctrine: unknown;
  const path = process.env.WEALTH_SEED_DOCTRINE;
  if (path) {
    let raw: string;
    try {
      raw = await readFile(path, 'utf8');
    } catch (error) {
      if (error instanceof Error && 'code' in error) {
        throw new WealthError(`WEALTH_SEED_DOCTRINE could not be read (${error.code}).`);
      }
      throw error;
    }
    try {
      doctrine = z.record(z.string(), z.unknown()).parse(JSON.parse(raw));
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) {
        throw new WealthError('WEALTH_SEED_DOCTRINE must contain one JSON object.');
      }
      throw error;
    }
  }
  const token = await getHominemAccessToken();
  const userKey = await accountKey(wealthDir(), token);
  identified(userKey);
  const accounts = await starlingAccounts(starlingConfig());
  if (!accounts.length) throw new WealthError('Starling returned no accounts to seed.');
  const hominem = new HominemMcp({ token: token.access_token, url: `${token.api_url}/api/mcp` });
  const response = seedResponseSchema.parse(
    await hominem.call('finance_seed', { accounts, ...(doctrine ? { doctrine } : {}) }),
  );
  const result = { ...response, run_id: randomInt(1, 2 ** 48 - 1) };
  await logRun(userKey, {
    run_id: result.run_id,
    ok: result.ok,
    accounts: accounts.length,
  });
  console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
}

async function runBalances(identified: Identified): Promise<number> {
  applyEnvDefaults();
  const token = await getHominemAccessToken();
  const userKey = await accountKey(wealthDir(), token);
  identified(userKey);
  const snapshot = await starlingBalances(starlingConfig());
  const hominem = new HominemMcp({ token: token.access_token, url: `${token.api_url}/api/mcp` });
  const response = z
    .object({ text: z.string() })
    .parse(await hominem.call('finance_balances', { ...snapshot, at: new Date().toISOString() }));
  await logRun(userKey, {
    run_id: randomInt(1, 2 ** 48 - 1),
    ok: true,
    accounts: snapshot.accounts.length,
    notes: snapshot.notes.length,
  });
  console.log(response.text);
  return 0;
}

export interface SyncOptions {
  bank?: 'starling';
  from?: string;
  until?: string;
  dryRun?: boolean;
}

function resolveSyncOptions({ bank, from, until: end, dryRun = false }: SyncOptions) {
  // Bank timestamps are UTC, so "today" has to be too. A local date would cut off evening
  // spending west of Greenwich and leave the checkpoint ahead of the next run's end date.
  const until = end ?? process.env.WEALTH_SYNC_TODAY ?? new Date().toISOString().slice(0, 10);
  const dates = from === undefined ? [until] : [from, until];
  if (!dates.every((date) => z.iso.date().safeParse(date).success)) {
    throw new WealthError('Sync dates must be valid YYYY-MM-DD calendar dates.');
  }
  if (from && from > until) throw new WealthError('The sync start must not be after its end.');
  return { bank, from, until, dryRun };
}

const balanceCheckSchema = z.object({
  accounts: z.array(
    z.object({
      name: z.string(),
      currency: z.string(),
      difference: z.number().nullable(),
    }),
  ),
});

/**
 * Holds each Starling account's ledger up against Starling's own balance. The sync's own checks
 * read the same feed it stored, so they can't tell when the feed itself left something out.
 */
async function balanceDifferences(
  hominem: HominemMcp,
  config: Parameters<typeof starlingBalances>[0],
): Promise<string[]> {
  try {
    const snapshot = await starlingBalances(config);
    const { accounts } = balanceCheckSchema.parse(
      await hominem.call('finance_balances', { ...snapshot, at: new Date().toISOString() }),
    );
    const warnings = snapshot.notes.map((note) => `Not compared to Starling's balances: ${note}`);
    for (const { name, currency, difference } of accounts) {
      if (difference === null || difference === 0) continue;
      warnings.push(
        `Starling ${name}: Hominem holds ${currency} ${Math.abs(difference).toFixed(2)} ${difference > 0 ? 'more' : 'less'} than Starling says. A transaction is missing, doubled or wrong. Sync again; if it stays, run \`hominem wealth balances\`.`,
      );
    }
    return warnings;
  } catch (error) {
    // The rows are already saved, so a failed check is a warning, never a failed sync.
    const why = error instanceof z.ZodError ? 'invalid response' : String(error);
    return [`Hominem's totals were not compared to Starling's balances: ${why}`];
  }
}

async function runSync(options: SyncOptions, identified: Identified): Promise<number> {
  applyEnvDefaults();
  const { bank, from, until, dryRun } = resolveSyncOptions(options);
  const token = await getHominemAccessToken();
  const dir = wealthDir();
  const userKey = await accountKey(dir, token);
  identified(userKey);
  const statePath = join(dir, `sync-${userKey}.json`);
  const state = await loadState(statePath);
  const since = (checkpoint: string | undefined, firstRun = FIRST_RUN_DAYS) =>
    from ?? minusDays(checkpoint ?? until, checkpoint ? OVERLAP_DAYS : firstRun);
  const wantsPlaid = bank !== 'starling';
  const banks = wantsPlaid ? await plaidBanks() : [];
  // A token from the env file predates per-bank checkpoints, so the old shared one is its own.
  const checkpoint = (item: PlaidItem) =>
    state.plaid_items?.[item.itemId] ??
    (item.accessToken === process.env.PLAID_ACCESS_TOKEN ? state.plaid_max : undefined);
  const bankSince = new Map(
    banks.map(({ item }) => [item.itemId, since(checkpoint(item), PLAID_FIRST_RUN_DAYS)]),
  );
  const windows = {
    starling_since: since(state.starling_max),
    plaid_since: [...bankSince.values()].sort()[0] ?? since(state.plaid_max, PLAID_FIRST_RUN_DAYS),
    until,
  };
  // The overlap would hide a checkpoint that's past `until`, so check the checkpoints themselves.
  const checkpoints = [state.starling_max, ...banks.map(({ item }) => checkpoint(item))];
  if (!from && checkpoints.some((date) => date && date > until)) {
    throw new WealthError(
      'The sync checkpoint is after the requested end date; pass --from explicitly.',
    );
  }

  const starlingToken = process.env.STARLING_API_TOKEN;
  if (bank === 'starling' && !starlingToken) {
    throw new WealthError('Set STARLING_API_TOKEN to sync Starling.');
  }
  if (!starlingToken && !banks.length)
    throw new WealthError(
      'No bank is connected. Set STARLING_API_TOKEN, or set the Plaid credentials and run `hominem plaid auth`.',
    );
  const warnings: string[] = [];
  if (wantsPlaid && !banks.length) {
    const missing = ['PLAID_CLIENT_ID', 'PLAID_SECRET'].filter((name) => !process.env[name]);
    warnings.push(
      missing.length
        ? `Plaid skipped: ${missing.join(', ')} not set.`
        : 'Plaid skipped: no bank is connected. Run `hominem plaid auth`.',
    );
  }
  if (!starlingToken) warnings.push('Starling skipped: STARLING_API_TOKEN is not set.');
  // One bank that won't answer mustn't stop the rest, Starling included.
  let bankFailed = false;
  let starlingFailed = false;
  let starling: Awaited<ReturnType<typeof pullStarlingFeeds>> = {
    feeds: [],
    notes: [],
    since: windows.starling_since,
    check: { accounts: [], present_ids: [], ended: [] },
  };
  if (starlingToken) {
    try {
      // With no checkpoint and no --from, this reads each account back to the day it opened.
      starling = await pullStarlingFeeds(
        !from && !state.starling_max ? null : windows.starling_since,
        until,
        { token: starlingToken, baseUrl: process.env.STARLING_API_BASE },
      );
      windows.starling_since = starling.since;
    } catch (error) {
      starlingFailed = true;
      bankFailed = true;
      warnings.push(`Starling could not be read: ${providerFailure(error)}`);
    }
  }
  warnings.push(...starling.notes);
  const pulls: Array<{
    item: PlaidItem;
    since: string;
    pull: Awaited<ReturnType<typeof pullPlaidTransactions>>;
  }> = [];
  for (const { item, config } of banks) {
    const bankWindow = bankSince.get(item.itemId)!;
    try {
      pulls.push({
        item,
        since: bankWindow,
        pull: await pullPlaidTransactions(bankWindow, until, config),
      });
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      bankFailed = true;
      warnings.push(bankFailure(item, error));
    }
  }
  const connected = connectedAccounts(banks, pulls);

  const batches: Array<{
    body: Record<string, unknown>;
    /** Set for a Plaid batch, which has its own bank and date window. */
    plaid?: { itemId: string; since: string };
  }> = [];
  // One account's feeds (main plus spaces) are batched together, so the server matches them
  // against the ledger in one go.
  for (const accountUid of new Set(starling.feeds.map((feed) => feed.accountUid))) {
    const feeds = starling.feeds.filter((feed) => feed.accountUid === accountUid);
    const items = feeds.flatMap((feed) => feed.feedItems.map((item) => ({ feed, item })));
    for (const batch of batchByKey(items, ({ item }) => {
      const row = asRecord(item);
      return amountKey(row?.['direction'], asRecord(row?.['amount'])?.['minorUnits']);
    })) {
      batches.push({
        body: {
          starling: feeds.flatMap((feed) => {
            const feedItems = batch.filter((entry) => entry.feed === feed).map(({ item }) => item);
            return feedItems.length ? [{ ...feed, feedItems }] : [];
          }),
        },
      });
    }
  }
  for (const { item, since: bankWindow, pull } of pulls) {
    const { loading, accounts, transactions } = pull;
    if (loading) {
      warnings.push(
        `Plaid is still loading ${bankName(item)}’s history, so some transactions are missing. Run sync again in a few minutes.`,
      );
    }
    // Every chunk lists the whole pull, so the server can spot pending rows the bank dropped.
    // Not while history is loading: a missing row proves nothing then.
    const present = loading ? {} : { present_ids: plaidTransactionIds(transactions) };
    const chunks = batchByKey(transactions, (transaction) => {
      const row = asRecord(transaction);
      return amountKey(row?.['account_id'], row?.['amount']);
    });
    // An empty pull still goes out: that's how a lone cancelled authorization gets noticed.
    for (const chunk of chunks.length ? chunks : [[]]) {
      batches.push({
        body: {
          plaid: { accounts, ...connected, ...present, transactions: chunk },
        },
        plaid: { itemId: item.itemId, since: bankWindow },
      });
    }
  }
  if (batches.length === 0 && !bankFailed) batches.push({ body: {} });

  const hominem = new HominemMcp({ token: token.access_token, url: `${token.api_url}/api/mcp` });
  const by_source: Record<string, number> = {};
  const held: z.infer<typeof syncResponseSchema>['held'] = [];
  const new_labels: string[] = [];
  const unmapped: z.infer<typeof syncResponseSchema>['unmapped'] = [];
  const linked: string[] = [];
  const result = {
    ok: true,
    added: 0,
    updated: 0,
    by_source,
    held,
    new_labels,
    unmapped,
    linked,
    windows,
    warnings,
    run_id: randomInt(1, 2 ** 48 - 1),
  };
  let starlingMax: string | null = null;
  const bankMax = new Map<string, string>();
  const rejectedBanks = new Set<string>();
  let starlingRejected = false;
  for (const batch of batches) {
    const response = syncResponseSchema.parse(
      await hominem.call('finance_sync', {
        ...batch.body,
        windows: batch.plaid ? { ...windows, plaid_since: batch.plaid.since } : windows,
        dryRun,
        linkTransfers: false,
      }),
    );
    result.ok &&= response.ok;
    result.added += response.added;
    result.updated += response.updated;
    for (const [source, count] of Object.entries(response.by_source)) {
      result.by_source[source] = (result.by_source[source] ?? 0) + count;
    }
    result.held.push(...response.held);
    result.new_labels.push(...response.new_labels);
    result.unmapped.push(...response.unmapped);
    result.linked.push(...response.linked);
    result.warnings.push(...response.warnings);
    if (response.rejected.length) {
      result.warnings.push(
        `${response.rejected.length} transaction(s) were rejected; fix the provider data and retry.`,
      );
      if (batch.plaid) rejectedBanks.add(batch.plaid.itemId);
      else starlingRejected = true;
    }
    const { starling_max, plaid_max } = response.watermarks;
    if (starling_max && (!starlingMax || starling_max > starlingMax)) starlingMax = starling_max;
    if (batch.plaid && plaid_max && plaid_max > (bankMax.get(batch.plaid.itemId) ?? '')) {
      bankMax.set(batch.plaid.itemId, plaid_max);
    }
  }
  // Starling rows are dated by the UK day, which in summer evenings is already the next UTC day.
  // Checkpoints live in the UTC days the windows use, or the next run would see one past its end.
  if (starlingMax && starlingMax > until) starlingMax = until;
  // A row with no account is never saved, so say so, and don't call it a success if that's all
  // there was.
  if (result.held.length) {
    const saved = Object.values(result.by_source).some((count) => count > 0);
    result.warnings.push(
      saved
        ? `${result.held.length} transaction(s) have no Hominem account and were not saved. Run \`hominem finance link\`, then sync again.`
        : `Nothing was saved: none of the ${result.held.length} transaction(s) has a Hominem account. Run \`hominem finance link\`, then sync again.`,
    );
    result.ok &&= saved;
  }
  const rowsOk = result.ok;
  result.ok &&= !bankFailed;
  if (!dryRun && rowsOk) {
    // Sent last, once every batch has landed: each batch claims its own older rows, so checking
    // earlier would flag rows a later batch is about to match. Only whole, successful pulls count.
    const checkedBanks = pulls.filter(({ pull }) => !pull.loading);
    const bankCheck = {
      ...(starlingToken && !starlingFailed && starling.check.accounts.length
        ? { starling: starling.check }
        : {}),
      ...(checkedBanks.length
        ? {
            plaid: checkedBanks.map(({ since: bankWindow, pull }) => ({
              since: bankWindow,
              accounts: pull.accounts.map(({ account_id, mask }) => ({
                account_id,
                ...(mask ? { mask } : {}),
              })),
              present_ids: plaidTransactionIds(pull.transactions),
              shared_masks: connected.shared_masks,
            })),
          }
        : {}),
    };
    const response = syncResponseSchema.parse(
      await hominem.call('finance_sync', {
        windows,
        linkTransfers: true,
        ...(Object.keys(bankCheck).length ? { bank_check: bankCheck } : {}),
      }),
    );
    result.linked.push(...response.linked);
    result.warnings.push(...response.warnings);
    if (starlingToken && !starlingFailed) {
      result.warnings.push(
        ...(await balanceDifferences(hominem, {
          token: starlingToken,
          baseUrl: process.env.STARLING_API_BASE,
        })),
      );
    }
  }
  result.new_labels = [...new Set(result.new_labels)];
  result.warnings = [...new Set(result.warnings)];

  if (!dryRun) {
    await bankHeld(join(dir, `pending_unmapped-${userKey}.json`), result.held);
    const heldFrom = (source: string, accountIds?: string[]) =>
      result.held.filter((row) => {
        if (row.source !== source) return false;
        const id = asRecord(row['route'])?.['providerAccountId'];
        // A row that doesn't say which bank it's from holds all of them back.
        return !accountIds || typeof id !== 'string' || accountIds.includes(id);
      });
    // Where the next run should start: past what landed, or back at anything that didn't.
    const advance = (options: {
      source: string;
      current: string | undefined;
      from: string;
      next: string | null | undefined;
      held: Array<{ date: string }>;
      blocked: boolean;
    }): string | undefined => {
      const { source, current, next, held, blocked } = options;
      if (!held.length && !blocked) return next && (!current || next > current) ? next : current;
      result.warnings.push(
        `${source} checkpoint was retained or rewound because some transactions need attention.`,
      );
      const retryFrom = held.reduce(
        (earliest, row) => (row.date < earliest ? row.date : earliest),
        options.from,
      );
      // The overlap already re-reads anything this close to the checkpoint. Only move it back for
      // older rows, or it'd creep further into the past on every run.
      return !current || retryFrom < minusDays(current, OVERLAP_DAYS) ? retryFrom : current;
    };
    // A bank that wasn't read has nothing to checkpoint.
    if (starlingToken && !starlingFailed) {
      const next = advance({
        source: 'Starling API',
        current: state.starling_max,
        from: windows.starling_since,
        next: starlingMax,
        held: heldFrom('Starling API'),
        blocked: starling.notes.length > 0 || starlingRejected,
      });
      if (next) state.starling_max = next;
    }
    for (const { item, since: bankWindow, pull } of pulls) {
      const accountIds = pull.accounts.map((account) => account.account_id);
      const masks = pull.accounts.flatMap((account) => (account.mask ? [account.mask] : []));
      // A token that lives in the env file stays there; no second copy of it.
      if (item.accessToken !== process.env.PLAID_ACCESS_TOKEN) {
        await savePlaidItem({ ...item, accountIds, masks });
      }
      // Moving past a half-loaded history would skip the older rows for good.
      if (pull.loading) continue;
      const next = advance({
        source: bankName(item),
        current: checkpoint(item),
        from: bankWindow,
        next: bankMax.get(item.itemId),
        held: heldFrom('Plaid', accountIds),
        blocked: rejectedBanks.has(item.itemId),
      });
      if (next) state.plaid_items = { ...state.plaid_items, [item.itemId]: next };
    }
    const latest = Object.values(state.plaid_items ?? {})
      .sort()
      .at(-1);
    if (latest) state.plaid_max = latest;
    await writeFileAtomic(statePath, `${JSON.stringify(state, null, 2)}\n`);
  }
  await logRun(userKey, {
    run_id: result.run_id,
    ok: result.ok,
    added: result.added,
    updated: result.updated,
    held: result.held.length,
    dryRun,
  });
  console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
}

const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=GBP';

function today(): string {
  return process.env.WEALTH_SYNC_TODAY ?? new Date().toLocaleDateString('en-CA');
}

async function connect(identified: Identified) {
  applyEnvDefaults();
  const token = await getHominemAccessToken();
  const userKey = await accountKey(wealthDir(), token);
  identified(userKey);
  return {
    userKey,
    hominem: new HominemMcp({ token: token.access_token, url: `${token.api_url}/api/mcp` }),
  };
}

const envelopeSchema = z.object({ ok: z.boolean() }).passthrough();
const diagnosticsSchema = z
  .object({
    sections: z
      .object({
        diagnostics: z
          .object({
            notes: z.array(z.string()).optional(),
            source_errors: z.record(z.string(), z.string()).optional(),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

async function runBrief(identified: Identified): Promise<number> {
  const { userKey, hominem } = await connect(identified);
  const dir = wealthDir();
  const snapshotPath = join(dir, `morning_brief_bills-${userKey}.json`);
  const previous = await readLocal(snapshotPath);
  const run_id = randomInt(1, 2 ** 48 - 1);
  const response = diagnosticsSchema
    .extend({ snapshot: z.object({ bills: z.array(z.unknown()) }).nullable() })
    .parse(
      await hominem.call('finance_wealth_brief', {
        date: today(),
        run_id,
        bills_only: Boolean(process.env.WEALTH_BRIEF_BILLS_ONLY),
        snapshot: previous.value ?? null,
      }),
    );
  const { snapshot, ...result } = response;
  if (previous.error) {
    result.sections.diagnostics.source_errors = {
      ...result.sections.diagnostics.source_errors,
      snapshot_read: `${snapshotPath} ${previous.error}`,
    };
  }
  if (snapshot && !process.env.WEALTH_BRIEF_NO_WRITE_SNAPSHOT) {
    await mkdir(dir, { recursive: true });
    await writeFileAtomic(snapshotPath, `${JSON.stringify(snapshot, null, 1)}\n`);
  }
  const ok = envelopeSchema.parse(result).ok;
  await logRun(userKey, { run_id, ok, routine: 'brief' });
  console.log(JSON.stringify(result, null, 1));
  return ok ? 0 : 1;
}

async function fetchFx(): Promise<{ fx?: Record<string, unknown>; note?: string }> {
  const url = process.env.WEALTH_FX_URL ?? FX_URL;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
    if (!response.ok) return { note: `fx rate unavailable (HTTP ${response.status})` };
    const body = z
      .object({ rates: z.object({ GBP: z.number().positive() }), date: z.iso.date().optional() })
      .parse(await response.json());
    return {
      fx: {
        rate_usd_to_gbp: body.rates.GBP,
        rate_date: body.date ?? null,
        rate_source: 'Frankfurter (ECB reference rate), fetched live',
      },
    };
  } catch (error) {
    if (
      error instanceof TypeError ||
      error instanceof DOMException ||
      error instanceof z.ZodError ||
      error instanceof SyntaxError
    ) {
      return { note: 'fx rate unavailable (request or response failed)' };
    }
    throw error;
  }
}

async function runLook(identified: Identified): Promise<number> {
  const { userKey, hominem } = await connect(identified);
  const inputsPath = join(wealthDir(), 'forward_look_inputs.json');
  const inputs = await readShaped(inputsPath, lookInputsShape);
  const { fx, note } = await fetchFx();
  const result = diagnosticsSchema.extend({ ok: z.boolean() }).parse(
    await hominem.call('finance_wealth_look', {
      as_of: today(),
      ...(inputs.value ? { inputs: inputs.value } : {}),
      ...(fx ? { fx } : {}),
    }),
  );
  const diagnostics = result.sections.diagnostics;
  const notes = [...(diagnostics.notes ?? [])];
  if (!inputs.value && !inputs.error) notes.push(`inputs file absent (${inputsPath})`);
  if (note) notes.push(note);
  diagnostics.notes = notes;
  if (inputs.error) {
    result.ok = false;
    diagnostics.source_errors = {
      ...diagnostics.source_errors,
      inputs: `${inputsPath} ${inputs.error}`,
    };
  }
  await logRun(userKey, { run_id: randomInt(1, 2 ** 48 - 1), ok: result.ok, routine: 'look' });
  console.log(JSON.stringify(result, null, 1));
  return result.ok ? 0 : 1;
}

async function runClose(identified: Identified): Promise<number> {
  const date = today();
  const month =
    process.env.WEALTH_CLOSE_MONTH ??
    new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 2, 1))
      .toISOString()
      .slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    process.stderr.write('month must be YYYY-MM\n');
    return 2;
  }
  const { userKey, hominem } = await connect(identified);
  const dir = wealthDir();
  const anchors = await readShaped(join(dir, 'monthly_close_anchors.json'), closeAnchorsShape);
  const cache = await readShaped(join(dir, `monthly_check_${month}_data.json`), closeCacheShape);
  const result = z.object({ md: z.string(), calls: z.number().int(), message: z.string() }).parse(
    await hominem.call('finance_wealth_close', {
      month,
      today: date,
      ...(anchors.value ? { anchors: anchors.value } : {}),
      ...(cache.value ? { cache: cache.value } : {}),
      ...(anchors.error ? { anchors_error: anchors.error } : {}),
      ...(cache.error ? { cache_error: cache.error } : {}),
    }),
  );
  await logRun(userKey, {
    run_id: randomInt(1, 2 ** 48 - 1),
    ok: true,
    routine: 'close',
    calls: result.calls,
  });
  const out = process.env.WEALTH_CLOSE_OUT;
  if (out) {
    await writeFile(out, result.md);
    process.stdout.write(`wrote ${out} (${result.calls} calls)\n`);
  } else {
    process.stdout.write(result.md);
  }
  return 0;
}

/** Why a provider read failed, or a rethrow when it's a bug of ours. */
function providerFailure(error: unknown): string {
  if (error instanceof WealthProviderError) return error.message;
  if (error instanceof z.ZodError || error instanceof SyntaxError) return 'invalid response';
  throw error;
}

type LocalFlag = { check: string; account: null; detail: string; severity: 'flag' | 'info' };

async function runIntegrity(identified: Identified): Promise<number> {
  const { userKey, hominem } = await connect(identified);
  const dir = wealthDir();
  const date = today();
  const state = await loadState(join(dir, `sync-${userKey}.json`)).catch(() => undefined);
  const flags: LocalFlag[] = [];
  const flag = (check: string, detail: string, severity: LocalFlag['severity'] = 'flag') =>
    flags.push({ check, account: null, detail, severity });
  const readInput = async (name: string, shape: z.ZodType) => {
    const file = await readShaped(join(dir, name), shape);
    if (file.error) flag('local_file', `skipped: ${name} ${file.error}`, 'info');
    return file.value;
  };
  const anchors = await readInput('manual_anchors.json', manualAnchorsShape);
  const watches = await readInput('cancellation_watches.json', cancellationWatchesShape);
  const input: Record<string, unknown> = {
    date,
    run_id: randomInt(1, 2 ** 48 - 1),
    // The service takes the shared checkpoints; the per-bank ones are this client's business.
    ...(state && Object.keys(state).length
      ? { sync_state: { starling_max: state.starling_max, plaid_max: state.plaid_max } }
      : {}),
    ...(anchors ? { manual_anchors: anchors } : {}),
    ...(watches ? { cancellation_watches: watches } : {}),
  };
  const banks = await plaidBanks();
  if (banks.length) {
    // A month before the checkpoint covers each ledger's gap window; the service reports shortfalls.
    const since = minusDays(state?.plaid_max ?? date, 30);
    const feeds: Array<Awaited<ReturnType<typeof pullPlaidTransactions>>> = [];
    const liabilities: Array<Awaited<ReturnType<typeof pullPlaidLiabilities>>> = [];
    const liabilities_skipped: Array<{ institution: string; error: string }> = [];
    for (const { item, config } of banks) {
      const institution = item.institution ?? 'Plaid';
      try {
        feeds.push(await pullPlaidTransactions(since, date, config));
      } catch (error) {
        flag(
          'provider_pull',
          `${institution} transactions could not be read: ${providerFailure(error)}`,
        );
      }
      // Liabilities are a separate read, so statements still get checked when transactions fail.
      try {
        liabilities.push(await pullPlaidLiabilities(config));
      } catch (error) {
        liabilities_skipped.push({ institution, error: providerFailure(error) });
      }
    }
    if (feeds.length || liabilities.length) {
      input.plaid = {
        accounts: feeds.flatMap((feed) => feed.accounts),
        transactions: feeds.flatMap((feed) => feed.transactions),
        // Claiming a window when a bank is missing would read as missing money.
        ...(feeds.length === banks.length ? { transactions_since: since } : {}),
        ...(liabilities.length
          ? {
              liabilities: {
                accounts: liabilities.flatMap((entry) => entry.accounts),
                liabilities: {
                  credit: liabilities.flatMap((entry) => entry.liabilities.credit),
                },
              },
            }
          : {}),
        ...(liabilities_skipped.length ? { liabilities_skipped } : {}),
      };
    }
  }
  if (process.env.STARLING_API_TOKEN) {
    // A superset of the checked window; the service trims it to the reconciliation dates.
    const until = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const starling = starlingConfig();
    try {
      const { feeds, notes } = await pullStarlingFeeds(
        minusDays(state?.starling_max ?? date, 8),
        until,
        starling,
      );
      input.starling = { feeds };
      for (const note of notes) flag('provider_pull', note, 'info');
    } catch (error) {
      flag('provider_pull', `Starling could not be read: ${providerFailure(error)}`);
    }
  }
  const result = z
    .object({ ok: z.boolean(), flags: z.array(z.unknown()) })
    .passthrough()
    .parse(await hominem.call('finance_wealth_integrity', input));
  result.flags.push(...flags);
  result.ok &&= !flags.some((entry) => entry.severity === 'flag');
  await logRun(userKey, { run_id: Number(input.run_id), ok: result.ok, routine: 'integrity' });
  console.log(JSON.stringify(result, null, 1));
  return result.ok ? 0 : 1;
}

export const seed = () => recorded('seed', runSeed);
export const balances = () => recorded('balances', runBalances);
export const sync = (options: SyncOptions = {}) =>
  recorded('sync', (identified) => runSync(options, identified));
export const brief = () => recorded('brief', runBrief);
export const look = () => recorded('look', runLook);
export const close = () => recorded('close', runClose);
export const integrity = () => recorded('integrity', runIntegrity);
