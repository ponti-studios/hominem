import { z } from 'zod';

const starlingAccountsSchema = z.object({
  accounts: z.array(
    z.object({
      accountUid: z.string().min(1),
      defaultCategory: z.string().min(1).optional(),
      currency: z.string().min(1),
      accountType: z.string().optional(),
      name: z.string().optional(),
    }),
  ),
});
const starlingGoalsSchema = z.object({
  savingsGoalList: z.array(
    z.object({ savingsGoalUid: z.string().min(1), name: z.string().nullable().optional() }),
  ),
});
const feedSchema = z.object({ feedItems: z.array(z.unknown()) });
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

function starlingRequest(options: StarlingConfig) {
  const base = providerBase(options.baseUrl ?? 'https://api.starlingbank.com');
  return async (path: string, params?: Record<string, string>) => {
    const url = new URL(base + path);
    for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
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
    if (!response.ok)
      throw new WealthProviderError(`Starling request failed (HTTP ${response.status}).`);
    return response.json();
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

export async function pullStarlingFeeds(since: string, until: string, options: StarlingConfig) {
  const request = starlingRequest(options);
  const accounts = starlingAccountsSchema.parse(await request('/api/v2/accounts')).accounts;
  const feeds: Array<{
    accountUid: string;
    currency: string;
    space: string | null;
    feedItems: unknown[];
  }> = [];
  const notes: string[] = [];
  const windows = starlingWindows(since, until);
  for (const account of accounts) {
    if (!account.defaultCategory)
      throw new WealthProviderError('Starling account is missing its default category.');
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
    };
    await collect(account.defaultCategory, null);
    try {
      const goals = starlingGoalsSchema.parse(
        await request(`/api/v2/account/${accountUid}/savings-goals`),
      );
      for (const goal of goals.savingsGoalList) {
        await collect(goal.savingsGoalUid, goal.name ?? null);
      }
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      notes.push(`Starling savings feeds could not be read: ${error.message}`);
    }
  }
  return { feeds, notes };
}

export async function starlingBalances(options: StarlingConfig) {
  const request = starlingRequest(options);
  const accounts = starlingAccountsSchema.parse(await request('/api/v2/accounts')).accounts;
  const balances: Array<{
    account: (typeof accounts)[number];
    balance: unknown;
    savingsGoalList: unknown[];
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
    try {
      savingsGoalList = z
        .object({ savingsGoalList: z.array(z.unknown()) })
        .parse(await request(`/api/v2/account/${accountUid}/savings-goals`)).savingsGoalList;
    } catch (error) {
      if (!(error instanceof WealthProviderError)) throw error;
      notes.push(
        `savings goals unavailable for ${account.name ?? account.accountUid}: ${error.message}`,
      );
    }
    balances.push({ account, balance, savingsGoalList });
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
