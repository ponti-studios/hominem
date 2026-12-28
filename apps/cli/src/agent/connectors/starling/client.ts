import { envOr, requireEnv } from '../../../env.ts';
import { asRecord, errorText, optionalString, records } from '../../guards.ts';
import { logEvent } from '../../log/agent_log.ts';

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

const DEFAULT_BASE = 'https://api.starlingbank.com';

interface StarlingItem {
  feedItemUid: string | null;
  date: string;
  merchant: string;
  amount: number;
  currency: string;
  direction: string;
  status: string | null;
  reference: string | null;
  accountUid: string | null;
  src: string | null;
  space: string | null;
}

export interface StarlingPullResult {
  items: StarlingItem[];
  notes: string[];
}

export interface StarlingConfig {
  token?: string;
  baseUrl?: string;
  dbPath?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface ApiCtx {
  token: string;
  base: string;
  timeoutMs: number;
  cfg: StarlingConfig;
}

function apiCtx(cfg: StarlingConfig): ApiCtx {
  return {
    token: cfg.token ?? requireEnv('STARLING_API_TOKEN'),
    base: (cfg.baseUrl ?? envOr('STARLING_API_BASE', DEFAULT_BASE)).replace(/\/$/, ''),
    timeoutMs: cfg.timeoutMs ?? 30_000,
    cfg,
  };
}

async function apiGet(
  ctx: ApiCtx,
  path: string,
  params?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const url = new URL(ctx.base + path);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  const tsRequest = new Date().toISOString();
  const tsRequestMs = Date.now();
  let parsed: unknown;
  let httpStatus = 0;
  try {
    const resp = await (ctx.cfg.fetchImpl ?? fetch)(url, {
      headers: { accept: 'application/json', authorization: `Bearer ${ctx.token}` },
      signal: AbortSignal.timeout(ctx.timeoutMs),
    });
    httpStatus = resp.status;
    parsed = await resp.json();
    if (!resp.ok) {
      throw new Error(`starling ${path} returned HTTP ${resp.status}`);
    }
  } catch (err) {
    logEvent('starling', ['GET', path], {
      tsRequest,
      tsRequestMs,
      tsResponse: new Date().toISOString(),
      tsResponseMs: Date.now(),
      httpStatus,
      ok: false,
      isError: true,
      error: errorText(err),
      path: ctx.cfg.dbPath,
    });
    throw err;
  }
  logEvent('starling', ['GET', path], {
    tsRequest,
    tsRequestMs,
    tsResponse: new Date().toISOString(),
    tsResponseMs: Date.now(),
    httpStatus,
    ok: true,
    params: Object.fromEntries(url.searchParams),
    response: parsed,
    path: ctx.cfg.dbPath,
  });
  return asRecord(parsed) ?? {};
}

const ukDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function starlingDay(timestamp: string): string {
  const time = Date.parse(timestamp);
  return Number.isNaN(time) ? timestamp.slice(0, 10) : ukDay.format(time);
}

export async function starlingPull(
  since: string,
  until: string,
  cfg: StarlingConfig = {},
): Promise<StarlingPullResult> {
  const ctx = apiCtx(cfg);
  const notes: string[] = [];

  const win = {
    minTransactionTimestamp: `${since}T00:00:00+00:00`,
    maxTransactionTimestamp: `${until}T00:00:00+00:00`,
  };

  async function collectFeedItems(
    uid: string,
    category: string,
    space: string | null,
    acctCurrency: string,
  ): Promise<StarlingItem[]> {
    const data = await apiGet(
      ctx,
      `/api/v2/feed/account/${uid}/category/${category}/transactions-between`,
      win,
    );
    const out: StarlingItem[] = [];
    for (const f of records(data['feedItems'])) {
      const amt = asRecord(f['amount']) ?? {};
      const minor = Number(amt['minorUnits'] ?? 0);
      const direction = optionalString(f['direction']) ?? '';
      const signed = direction === 'OUT' ? -(minor / 100) : minor / 100;
      out.push({
        feedItemUid: optionalString(f['feedItemUid']) ?? null,
        date: starlingDay(
          optionalString(f['transactionTime']) ?? optionalString(f['transactedAt']) ?? '',
        ),
        merchant:
          optionalString(f['counterPartyName']) ??
          optionalString(f['reference']) ??
          optionalString(f['source']) ??
          '',
        amount: round2(signed),
        currency: optionalString(amt['currency']) ?? acctCurrency,
        direction,
        status: optionalString(f['status']) ?? null,
        reference: optionalString(f['reference']) ?? null,
        accountUid: uid,
        src: optionalString(f['source']) ?? null,
        space,
      });
    }
    return out;
  }

  const accountsBody = await apiGet(ctx, '/api/v2/accounts');
  const accounts = records(accountsBody['accounts']).map((a) => ({
    accountUid: String(a['accountUid']),
    defaultCategory: String(a['defaultCategory']),
    currency: String(a['currency']),
  }));

  const items: StarlingItem[] = [];
  for (const acct of accounts) {
    const uid = acct.accountUid;
    items.push(...(await collectFeedItems(uid, acct.defaultCategory, null, acct.currency)));
    try {
      const goals = await apiGet(ctx, `/api/v2/account/${uid}/savings-goals`);
      for (const g of records(goals['savingsGoalList'])) {
        const goalUid = String(g['savingsGoalUid']);
        const name = optionalString(g['name']) ?? null;
        items.push(...(await collectFeedItems(uid, goalUid, name, acct.currency)));
      }
    } catch (err) {
      notes.push(
        `savings goals unavailable for ${uid.slice(0, 8)}: ${errorText(err)} — ` +
          `Space feed rows for this account were not pulled`,
      );
    }
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { items, notes };
}

interface StarlingSpaceBalance {
  name: string;
  saved: number;
  target: number | null;
}

interface StarlingBalance {
  accountUid: string;
  name: string;
  accountType: string;
  currency: string;
  cleared: number;
  effective: number;
  pending: number;
  overdraft: number;
  spaces: StarlingSpaceBalance[];
}

export interface StarlingBalancesResult {
  accounts: StarlingBalance[];
  notes: string[];
}

function minorToMajor(m: unknown): number {
  const minor = Number(asRecord(m)?.['minorUnits'] ?? 0);
  return round2(minor / 100);
}

export async function starlingBalances(cfg: StarlingConfig = {}): Promise<StarlingBalancesResult> {
  const ctx = apiCtx(cfg);
  const notes: string[] = [];
  const accountsBody = await apiGet(ctx, '/api/v2/accounts');
  const accounts: StarlingBalance[] = [];
  for (const a of records(accountsBody['accounts'])) {
    const uid = String(a['accountUid']);
    const name = String(a['name'] ?? uid.slice(0, 8));
    let bal: Record<string, unknown>;
    try {
      bal = await apiGet(ctx, `/api/v2/accounts/${uid}/balance`);
    } catch (err) {
      notes.push(`balance unavailable for ${name}: ${errorText(err)}`);
      continue;
    }
    const spaces: StarlingSpaceBalance[] = [];
    try {
      const goals = await apiGet(ctx, `/api/v2/account/${uid}/savings-goals`);
      for (const g of records(goals['savingsGoalList'])) {
        spaces.push({
          name: optionalString(g['name']) ?? optionalString(g['savingsGoalUid']) ?? 'Space',
          saved: minorToMajor(g['totalSaved']),
          target: g['target'] ? minorToMajor(g['target']) : null,
        });
      }
    } catch (err) {
      notes.push(`savings goals unavailable for ${name}: ${errorText(err)}`);
    }
    accounts.push({
      accountUid: uid,
      name,
      accountType: String(a['accountType'] ?? ''),
      currency: String(bal['currency'] ?? a['currency']),
      cleared: minorToMajor(bal['clearedBalance']),
      effective: minorToMajor(bal['effectiveBalance']),
      pending: minorToMajor(bal['pendingTransactions']),
      overdraft: minorToMajor(bal['acceptedOverdraft']),
      spaces,
    });
  }
  return { accounts, notes };
}

export interface StarlingAccountIdentity {
  accountUid: string;
  name: string;
  accountType: string;
  currency: string;
}

export async function starlingAccounts(
  cfg: StarlingConfig = {},
): Promise<StarlingAccountIdentity[]> {
  const ctx = apiCtx(cfg);
  const body = await apiGet(ctx, '/api/v2/accounts');
  const accounts: StarlingAccountIdentity[] = [];
  for (const a of records(body['accounts'])) {
    const uid = String(a['accountUid']);
    accounts.push({
      accountUid: uid,
      name: String(a['name'] ?? uid.slice(0, 8)),
      accountType: String(a['accountType'] ?? ''),
      currency: String(a['currency']),
    });
  }
  return accounts;
}
