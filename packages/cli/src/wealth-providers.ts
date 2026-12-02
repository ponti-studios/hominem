import { z } from 'zod';

const starlingAccountsSchema = z.object({
  accounts: z.array(
    z.object({
      accountUid: z.string().min(1),
      defaultCategory: z.string().min(1).optional(),
      currency: z.string().min(1),
      accountType: z.string().optional(),
      name: z.string().optional(),
      createdAt: z.string().optional(),
    }),
  ),
});
// Spaces are categories on the account: a savings space is a savings goal, a spending space
// backs a Kite or Connected card. Each has its own feed.
const starlingSpacesSchema = z.object({
  savingsGoals: z
    .array(z.object({ savingsGoalUid: z.string().min(1), name: z.string().nullable().optional() }))
    .default([]),
  spendingSpaces: z
    .array(z.object({ spaceUid: z.string().min(1), name: z.string().nullable().optional() }))
    .default([]),
});
// The same endpoint with the money in each space, for comparing the ledger to Starling's balances.
const starlingSpaceBalancesSchema = z.object({
  savingsGoals: z.array(z.looseObject({})).default([]),
  spendingSpaces: z
    .array(
      z.looseObject({
        spaceUid: z.string().optional(),
        name: z.string().nullable().optional(),
        balance: z.unknown().optional(),
      }),
    )
    .default([]),
});
const feedSchema = z.object({ feedItems: z.array(z.unknown()) });
// A card purchase that rounds up to a savings space.
const roundUpPurchaseSchema = z.object({
  feedItemUid: z.string().min(1),
  transactionTime: z.string().min(1),
  status: z.enum(['SETTLED', 'PENDING', 'REVERSED']),
  roundUp: z.object({
    goalCategoryUid: z.string().min(1),
    amount: z.object({ currency: z.string().min(1), minorUnits: z.number().int().positive() }),
  }),
});
const plaidAccountsSchema = z.object({
  accounts: z.array(
    z.object({
      account_id: z.string(),
      name: z.string().optional(),
      mask: z.string().nullable().optional(),
      type: z.string().optional(),
      subtype: z.string().nullable().optional(),
      balances: z
        .object({
          current: z.number().nullable().optional(),
          iso_currency_code: z.string().nullable().optional(),
        })
        .optional(),
    }),
  ),
});
const plaidTransactionsSchema = z.object({
  transactions: z.array(z.unknown()),
  total_transactions: z.number().int().nonnegative(),
});

export class WealthProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WealthProviderError';
  }
}

interface StarlingConfig {
  token: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

function providerBase(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  ) {
    throw new WealthProviderError('Provider URLs must use HTTPS or loopback HTTP.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new WealthProviderError('Provider URLs cannot contain credentials, query, or fragment.');
  }
  return url.toString().replace(/\/$/, '');
}

// Every permission the CLI reads with, so one token covers sync, balances and the integrity check.
const STARLING_SCOPES =
  'account-list:read, account:read, balance:read, savings-goal:read, space:read and transaction:read';

// A personal token gets 5 requests a second. A long history or several spaces can pass that, and
// Starling says how long to wait, so wait and ask again before giving up.
const STARLING_RETRIES = 5;
const STARLING_MAX_WAIT_MS = 30_000;

function retryDelayMs(response: Response): number {
  // A missing header is null, and Number(null) is 0: that would skip the one-second fallback.
  const header = response.headers.get('retry-after')?.trim();
  const seconds = header ? Number(header) : Number.NaN;
  return Number.isFinite(seconds) && seconds >= 0
    ? Math.min(seconds * 1000, STARLING_MAX_WAIT_MS)
    : 1000;
}

function starlingRequest(options: StarlingConfig) {
  const base = providerBase(options.baseUrl ?? 'https://api.starlingbank.com');
  return async (path: string, params?: Record<string, string>) => {
    const url = new URL(base + path);
    for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await (options.fetchImpl ?? fetch)(url, {
          headers: { accept: 'application/json', authorization: `Bearer ${options.token}` },
          signal: AbortSignal.timeout(30_000),
          redirect: 'error',
        });
      } catch (error) {
        if (error instanceof TypeError || error instanceof DOMException) {
          throw new WealthProviderError('Starling request could not be completed.');
        }
        throw error;
      }
      if (response.status === 429 && attempt < STARLING_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs(response)));
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        throw new WealthProviderError(
          `Starling refused the token (HTTP ${response.status}): it may be expired, revoked, or missing a permission. In the Starling developer portal, make a personal access token with ${STARLING_SCOPES}, set STARLING_API_TOKEN to it, then sync again.`,
        );
      }
      if (response.status === 429) {
        throw new WealthProviderError(
          'Starling is limiting how fast we ask (HTTP 429). Wait a few minutes, then sync again.',
        );
      }
      if (!response.ok)
        throw new WealthProviderError(`Starling request failed (HTTP ${response.status}).`);
      return response.json();
    }
  };
}

export async function starlingAccounts(options: StarlingConfig) {
  return starlingAccountsSchema.parse(await starlingRequest(options)('/api/v2/accounts')).accounts;
}

// Starling rejects a feed request that spans more than this.
const STARLING_MAX_DAYS = 364;

function plusDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Cuts an inclusive date range into feed queries Starling will accept, oldest first. */
function starlingWindows(since: string, until: string) {
  const windows: Array<Record<string, string>> = [];
  for (let start = since; start <= until; start = plusDays(start, STARLING_MAX_DAYS + 1)) {
    const last = plusDays(start, STARLING_MAX_DAYS);
    windows.push({
      minTransactionTimestamp: `${start}T00:00:00+00:00`,
      // The end date is inclusive, or today's spending never shows up.
      maxTransactionTimestamp: `${last < until ? last : until}T23:59:59.999+00:00`,
    });
  }
  return windows;
}

// Starling opened in 2014, so nothing is older. Used when an account doesn't say when it opened.
const STARLING_EARLIEST = '2014-01-01';

function accountStart(createdAt: string | undefined): string {
  const date = createdAt?.slice(0, 10);
  return date && z.iso.date().safeParse(date).success ? date : STARLING_EARLIEST;
}

/**
 * Starling moves a round-up out of the main account into the savings space at once, but only the
 * space's feed shows it (a credit). The main feed shows the purchase alone, so an account's
 * ledger would read high by every round-up. This adds the missing debit, one per purchase, with
 * its own stable id so a second sync adds nothing. It stays settled even when the purchase is
 * pending or was reversed, because the space credit is already settled and stays put.
 *
 * A debit only goes out when its space's feed was read, so the credit lands with it. Without the
 * credit the account would read low by the round-up, so those debits wait for a sync that can.
 */
function roundUpDebits(items: unknown[], readSpaces: ReadonlySet<string>) {
  const debits: unknown[] = [];
  let held = 0;
  for (const item of items) {
    const purchase = roundUpPurchaseSchema.safeParse(item);
    if (!purchase.success) continue;
    const { feedItemUid, transactionTime, roundUp } = purchase.data;
    if (!readSpaces.has(roundUp.goalCategoryUid)) {
      held += 1;
      continue;
    }
    debits.push({
      feedItemUid: `${feedItemUid}:round-up`,
      transactionTime,
      direction: 'OUT',
      amount: roundUp.amount,
      source: 'INTERNAL_TRANSFER',
      counterPartyName: 'Round-up',
      status: 'SETTLED',
    });
  }
  return { debits, held };
}

/**
 * Reads every feed Starling has for the account: the main one plus each space.
 * With no `since`, each account is read from the day it opened, so a first sync brings all of it.
 * `since` in the result is the earliest day actually read.
 */
export async function pullStarlingFeeds(
  since: string | null,
  until: string,
  options: StarlingConfig,
) {
  const request = starlingRequest(options);
  const accounts = starlingAccountsSchema.parse(await request('/api/v2/accounts')).accounts;
  const feeds: Array<{
    accountUid: string;
    currency: string;
    space: string | null;
    feedItems: unknown[];
  }> = [];
  const notes: string[] = [];
  // Accounts whose main feed and every space were read: only then does a row the bank doesn't list
  // mean anything.
  const complete = new Set<string>();
  let earliest: string | null = null;
  for (const account of accounts) {
    if (!account.defaultCategory)
      throw new WealthProviderError('Starling account is missing its default category.');
    const start = since ?? accountStart(account.createdAt);
    if (!earliest || start < earliest) earliest = start;
    const windows = starlingWindows(start, until);
    const accountUid = encodeURIComponent(account.accountUid);
    const collect = async (category: string, space: string | null) => {
      const feedItems: unknown[] = [];
      for (const window of windows) {
        const body = feedSchema.parse(
          await request(
            `/api/v2/feed/account/${accountUid}/category/${encodeURIComponent(category)}/transactions-between`,
            window,
          ),
        );
        feedItems.push(...body.feedItems);
      }
      feeds.push({ accountUid: account.accountUid, currency: account.currency, space, feedItems });
      return feedItems;
    };
    const main = await collect(account.defaultCategory, null);
    // Only the main feed is missing round-ups; a space's feed already has its credits.
    const readSpaces = new Set<string>();
    try {
      const spaces = starlingSpacesSchema.parse(
        await request(`/api/v2/account/${accountUid}/spaces`),
      );
      for (const goal of spaces.savingsGoals) {
        await collect(goal.savingsGoalUid, goal.name ?? null);
        readSpaces.add(goal.savingsGoalUid);
      }
      for (const space of spaces.spendingSpaces) {
        await collect(space.spaceUid, space.name ?? null);
      }
      complete.add(account.accountUid);
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      notes.push(`Starling spaces could not be read: ${error.message}`);
    }
    const { debits, held } = roundUpDebits(main, readSpaces);
    main.push(...debits);
    if (held) {
      notes.push(
        `${held} round-up(s) on ${account.name ?? account.accountUid} were not added: their savings space could not be read. The next sync adds them.`,
      );
    }
  }
  return { feeds, notes, since: earliest ?? since ?? until, check: starlingCheck(feeds, complete) };
}

const checkedItemSchema = z.object({ feedItemUid: z.string(), status: z.string().optional() });

/** Every ID Starling listed for the accounts read in full, and which of them it says didn't happen. */
function starlingCheck(
  feeds: Array<{ accountUid: string; feedItems: unknown[] }>,
  complete: ReadonlySet<string>,
) {
  const presentIds: string[] = [];
  const ended: Array<{ id: string; status: string }> = [];
  for (const feed of feeds) {
    if (!complete.has(feed.accountUid)) continue;
    for (const entry of feed.feedItems) {
      const item = checkedItemSchema.safeParse(entry);
      if (!item.success) continue;
      presentIds.push(item.data.feedItemUid);
      const { status } = item.data;
      if (status === 'DECLINED' || status === 'REVERSED') {
        ended.push({ id: item.data.feedItemUid, status });
      }
    }
  }
  return { accounts: [...complete], present_ids: presentIds, ended };
}

export async function starlingBalances(options: StarlingConfig) {
  const request = starlingRequest(options);
  const accounts = starlingAccountsSchema.parse(await request('/api/v2/accounts')).accounts;
  const balances: Array<{
    account: (typeof accounts)[number];
    balance: unknown;
    savingsGoalList: unknown[];
    /** False when the spaces couldn't be read, so the balance is only part of the money. */
    spacesRead: boolean;
  }> = [];
  const notes: string[] = [];
  for (const account of accounts) {
    const accountUid = encodeURIComponent(account.accountUid);
    let balance: unknown;
    try {
      balance = await request(`/api/v2/accounts/${accountUid}/balance`);
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      notes.push(`balance unavailable for ${account.name ?? account.accountUid}: ${error.message}`);
      continue;
    }
    let savingsGoalList: unknown[] = [];
    let spacesRead = true;
    try {
      const spaces = starlingSpaceBalancesSchema.parse(
        await request(`/api/v2/account/${accountUid}/spaces`),
      );
      // A spending space holds money too, so it's listed with the savings goals.
      savingsGoalList = [
        ...spaces.savingsGoals,
        ...spaces.spendingSpaces.map(({ spaceUid, name, balance: totalSaved }) => ({
          savingsGoalUid: spaceUid,
          name,
          totalSaved,
        })),
      ];
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      spacesRead = false;
      notes.push(`spaces unavailable for ${account.name ?? account.accountUid}: ${error.message}`);
    }
    balances.push({ account, balance, savingsGoalList, spacesRead });
  }
  return { accounts: balances, notes };
}

interface PlaidConfig {
  clientId: string;
  secret: string;
  accessToken: string;
  baseUrl?: string;
  environment?: 'sandbox' | 'production';
  fetchImpl?: typeof fetch;
}

function plaidRequest(options: PlaidConfig) {
  const base = providerBase(
    options.baseUrl ??
      (options.environment === 'production'
        ? 'https://production.plaid.com'
        : 'https://sandbox.plaid.com'),
  );
  return async (path: string, body: Record<string, unknown>) => {
    let response: Response;
    try {
      response = await (options.fetchImpl ?? fetch)(base + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_id: options.clientId,
          secret: options.secret,
          access_token: options.accessToken,
          ...body,
        }),
        signal: AbortSignal.timeout(300_000),
        redirect: 'error',
      });
    } catch (error) {
      if (error instanceof TypeError || error instanceof DOMException) {
        throw new WealthProviderError('Plaid request could not be completed.');
      }
      throw error;
    }
    if (!response.ok) {
      const reason = await plaidReason(response, [
        options.clientId,
        options.secret,
        options.accessToken,
      ]);
      throw new WealthProviderError(`Plaid request failed (HTTP ${response.status})${reason}.`);
    }
    return response.json();
  };
}

const plaidErrorSchema = z.object({
  error_code: z.string().nullable().optional(),
  error_message: z.string().nullable().optional(),
});

/** Plaid's own explanation, with our credentials scrubbed in case it ever echoes one back. */
async function plaidReason(response: Response, secrets: string[]): Promise<string> {
  const body = plaidErrorSchema.safeParse(await response.json().catch(() => null));
  if (!body.success) return '';
  let reason = [body.data.error_code, body.data.error_message].filter(Boolean).join(': ');
  for (const secret of secrets) reason = reason.replaceAll(secret, '[redacted]');
  reason = reason.slice(0, 200).replace(/\.+$/, '');
  return reason && `: ${reason}`;
}

export async function plaidAccounts(options: PlaidConfig) {
  return plaidAccountsSchema.parse(await plaidRequest(options)('/accounts/get', {})).accounts;
}

/** Plaid fetches a newly connected bank's history in the background, newest first. */
async function plaidHistoryLoading(request: ReturnType<typeof plaidRequest>): Promise<boolean> {
  const { transactions_update_status: status } = z
    .object({ transactions_update_status: z.string().optional() })
    .parse(await request('/transactions/sync', { count: 1 }));
  return status !== 'HISTORICAL_UPDATE_COMPLETE';
}

/** `loading` means Plaid doesn't have all the history yet, so this pull may be missing rows. */
export async function pullPlaidTransactions(since: string, until: string, options: PlaidConfig) {
  const request = plaidRequest(options);
  const { accounts } = plaidAccountsSchema.parse(await request('/accounts/get', {}));
  // Asked before the pull: "done" then means everything below is there.
  const loading = await plaidHistoryLoading(request);
  const transactions: unknown[] = [];
  let total = Number.POSITIVE_INFINITY;
  while (transactions.length < total) {
    let response: unknown;
    try {
      response = await request('/transactions/get', {
        start_date: since,
        end_date: until,
        options: { count: 500, offset: transactions.length },
      });
    } catch (error) {
      // The first minute or so after connecting, there's nothing to hand out at all.
      if (loading && String(error).includes('PRODUCT_NOT_READY')) break;
      throw error;
    }
    const page = plaidTransactionsSchema.parse(response);
    if (page.transactions.length === 0 && transactions.length < page.total_transactions) {
      throw new WealthProviderError('Plaid returned an incomplete transactions page.');
    }
    transactions.push(...page.transactions);
    total = page.total_transactions;
  }
  return { accounts, transactions, loading };
}

export async function pullPlaidLiabilities(options: PlaidConfig) {
  const body = z
    .object({
      accounts: z.array(z.unknown()),
      liabilities: z.object({ credit: z.array(z.unknown()).nullable().optional() }),
    })
    .parse(await plaidRequest(options)('/liabilities/get', {}));
  return { accounts: body.accounts, liabilities: { credit: body.liabilities.credit ?? [] } };
}
