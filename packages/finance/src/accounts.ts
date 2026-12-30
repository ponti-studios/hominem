import crypto from 'node:crypto';

import { db, sql } from '@hominem/db/core';
import type { AppFinanceAccounts } from '@hominem/db/types';
import type { Insertable, Selectable, Updateable } from 'kysely';

import { ensureInstitutionExists } from './institutions';
import { releaseProviderIds } from './provider-append';
import { getAffectedRows } from './utils';

export type AccountWithBalance = Selectable<AppFinanceAccounts> & { currentBalance: number };

export type FinanceAccountsResult = {
  accounts: Array<{
    id: string;
    name: string;
    accountType: string;
    currencyCode: string;
    allowedCurrencies: string[];
    lifecycleStatus: string;
    includeInNetWorth: boolean;
    balanceCents: number;
    provider: string | null;
    providerAccountId: string | null;
    accountNumber: string | null;
  }>;
  count: number;
  totalCount: number;
};

export function normalizeAllowedCurrencies(
  currencyCode: string,
  allowedCurrencies: readonly string[] = [],
): string[] {
  const primaryCurrency = currencyCode.toUpperCase();
  const additionalCurrencies = [
    ...new Set(allowedCurrencies.map((currency) => currency.toUpperCase())),
  ]
    .filter((currency) => currency !== primaryCurrency)
    .sort();
  return [primaryCurrency, ...additionalCurrencies];
}

type CreateAccountInput = Partial<Insertable<AppFinanceAccounts>> & {
  userId: string;
  name: string;
  currencyCode: string;
};

type UpdateAccountInput = Partial<Updateable<AppFinanceAccounts>> & {
  id: string;
  userId?: string;
};

type UpsertAccountInput = Partial<Insertable<AppFinanceAccounts>> & {
  userId: string;
  currencyCode: string;
};

async function getBalances(accountIds: string[]): Promise<Map<string, number>> {
  if (accountIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .selectFrom('app.financeTransactions')
    .select((eb) => ['accountId', eb.fn.sum<number>('amount').as('balance')])
    .where('accountId', 'in', accountIds)
    .where('pending', '=', false)
    .groupBy('accountId')
    .execute();

  return new Map(rows.map((row) => [row.accountId, Number(row.balance ?? 0)]));
}

async function withBalance<T extends Selectable<AppFinanceAccounts>>(
  account: T,
): Promise<T & { currentBalance: number }> {
  const balances = await getBalances([account.id]);
  return { ...account, currentBalance: balances.get(account.id) ?? 0 };
}

async function withBalances<T extends Selectable<AppFinanceAccounts>>(
  accounts: T[],
): Promise<(T & { currentBalance: number })[]> {
  const balances = await getBalances(accounts.map((account) => account.id));
  return accounts.map((account) => ({
    ...account,
    currentBalance: balances.get(account.id) ?? 0,
  }));
}

export async function createAccount(input: CreateAccountInput): Promise<AccountWithBalance> {
  const result = await db
    .insertInto('app.financeAccounts')
    .values({
      ...input,
      id: input.id ?? crypto.randomUUID(),
      accountType: input.accountType ?? 'checking',
      metadata: input.metadata ?? {},
    })
    .returningAll()
    .executeTakeFirst();

  if (!result) {
    throw new Error('Failed to create account');
  }

  return withBalance(result);
}

export interface CreateOrGetAccountInput {
  userId: string;
  name: string;
  currencyCode: string;
  allowedCurrencies?: string[];
  institution?: string | null;
  mask?: string | null;
  provider?: string | null;
  providerAccountId?: string | null;
  status?: 'open' | 'closed';
  accountType?: string;
  includeInNetWorth?: boolean;
  dryRun?: boolean;
}

export interface CreateOrGetAccountResult {
  id: string | null;
  name: string;
  currencyCode: string;
  allowedCurrencies: string[];
  status: string;
  includeInNetWorth: boolean;
  provider: string | null;
  providerAccountId: string | null;
  created: boolean;
}

export async function createOrGetAccount(
  input: CreateOrGetAccountInput,
): Promise<CreateOrGetAccountResult> {
  const name = input.name.trim();
  const provider = input.provider?.trim().toLowerCase() || null;
  const providerAccountId = input.providerAccountId?.trim() || null;

  if (provider && providerAccountId) {
    const byIdentity = await db
      .selectFrom('app.financeAccounts')
      .select([
        'id',
        'name',
        'allowedCurrencies',
        'currencyCode',
        'lifecycleStatus',
        'includeInNetWorth',
        'provider',
        'providerAccountId',
      ])
      .where('userId', '=', input.userId)
      .where('provider', '=', provider)
      .where('providerAccountId', '=', providerAccountId)
      .orderBy('id', 'asc')
      .limit(1)
      .executeTakeFirst();
    if (byIdentity) {
      return {
        id: byIdentity.id,
        name: byIdentity.name,
        currencyCode: byIdentity.currencyCode,
        allowedCurrencies: normalizeAllowedCurrencies(
          byIdentity.currencyCode,
          byIdentity.allowedCurrencies ?? [],
        ),
        status: byIdentity.lifecycleStatus,
        includeInNetWorth: byIdentity.includeInNetWorth,
        provider: byIdentity.provider,
        providerAccountId: byIdentity.providerAccountId,
        created: false,
      };
    }
  }

  const existing = await db
    .selectFrom('app.financeAccounts')
    .select([
      'id',
      'name',
      'allowedCurrencies',
      'currencyCode',
      'lifecycleStatus',
      'includeInNetWorth',
      'provider',
      'providerAccountId',
    ])
    .where('userId', '=', input.userId)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .orderBy('id', 'asc')
    .limit(1)
    .executeTakeFirst();

  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      currencyCode: existing.currencyCode,
      allowedCurrencies: normalizeAllowedCurrencies(
        existing.currencyCode,
        existing.allowedCurrencies ?? [],
      ),
      status: existing.lifecycleStatus,
      includeInNetWorth: existing.includeInNetWorth,
      provider: existing.provider,
      providerAccountId: existing.providerAccountId,
      created: false,
    };
  }

  const status = input.status ?? 'open';
  const includeInNetWorth = input.includeInNetWorth ?? true;
  if (input.dryRun) {
    return {
      id: null,
      name,
      currencyCode: input.currencyCode.toUpperCase(),
      allowedCurrencies: normalizeAllowedCurrencies(input.currencyCode, input.allowedCurrencies),
      status,
      includeInNetWorth,
      provider,
      providerAccountId,
      created: true,
    };
  }

  const id = crypto.randomUUID();
  const currencyCode = input.currencyCode.toUpperCase();
  const allowedCurrencies = normalizeAllowedCurrencies(currencyCode, input.allowedCurrencies);
  const institutionId = input.institution
    ? (await ensureInstitutionExists(input.institution)).id
    : null;
  await db
    .insertInto('app.financeAccounts')
    .values({
      id,
      userId: input.userId,
      name,
      currencyCode,
      allowedCurrencies,
      lifecycleStatus: status,
      includeInNetWorth,
      accountType: input.accountType ?? 'checking',
      metadata: {},
      ...(institutionId ? { institutionId } : {}),
      ...(input.mask ? { mask: input.mask } : {}),
      ...(provider ? { provider } : {}),
      ...(providerAccountId ? { providerAccountId } : {}),
    })
    .execute();

  return {
    id,
    name,
    currencyCode,
    allowedCurrencies,
    status,
    includeInNetWorth,
    provider,
    providerAccountId,
    created: true,
  };
}

function accountsForUser(userId: string) {
  return db
    .selectFrom('app.financeAccounts')
    .where('userId', '=', userId)
    .orderBy('name', 'asc')
    .orderBy('id', 'asc');
}

export async function listAccounts(
  userId: string,
  options?: { includeClosed?: boolean; includeArchived?: boolean; limit?: number },
): Promise<AccountWithBalance[]> {
  let query = accountsForUser(userId);
  if (!options?.includeClosed) {
    query = query.where('lifecycleStatus', '!=', 'closed');
  }
  if (options?.includeArchived === false) {
    query = query.where('archivedAt', 'is', null);
  }
  if (options?.limit !== undefined) {
    query = query.limit(options.limit);
  }
  const accounts = await query.selectAll().execute();
  return withBalances(accounts);
}

export async function countAccounts(
  userId: string,
  options?: { includeClosed?: boolean; includeArchived?: boolean },
): Promise<number> {
  let query = db
    .selectFrom('app.financeAccounts')
    .select((eb) => eb.fn.countAll<number>().as('count'))
    .where('userId', '=', userId);
  if (!options?.includeClosed) {
    query = query.where('lifecycleStatus', '!=', 'closed');
  }
  if (options?.includeArchived === false) {
    query = query.where('archivedAt', 'is', null);
  }
  const row = await query.executeTakeFirst();
  return Number(row?.count ?? 0);
}

export async function getFinanceAccountList(
  userId: string,
  options?: { includeClosed?: boolean; includeArchived?: boolean; limit?: number },
): Promise<FinanceAccountsResult> {
  const [accounts, totalCount] = await Promise.all([
    listAccounts(userId, {
      includeClosed: options?.includeClosed,
      includeArchived: options?.includeArchived,
      limit: options?.limit,
    }),
    countAccounts(userId, {
      includeClosed: options?.includeClosed,
      includeArchived: options?.includeArchived,
    }),
  ]);

  return {
    accounts: accounts.map((account) => ({
      id: account.id,
      name: account.name,
      accountType: account.accountType,
      currencyCode: account.currencyCode,
      allowedCurrencies: [...new Set([account.currencyCode, ...(account.allowedCurrencies ?? [])])],
      lifecycleStatus: account.lifecycleStatus,
      includeInNetWorth: account.includeInNetWorth,
      balanceCents: Math.round(account.currentBalance * 100),
      provider: account.provider,
      providerAccountId: account.providerAccountId,
      accountNumber: account.mask,
    })),
    count: accounts.length,
    totalCount,
  };
}

export async function getAccountById(
  accountId: string,
  userId?: string,
): Promise<AccountWithBalance | null> {
  if (userId) {
    const result = await db
      .selectFrom('app.financeAccounts')
      .selectAll()
      .where('id', '=', accountId)
      .where('userId', '=', userId)
      .limit(1)
      .executeTakeFirst();
    return result ? withBalance(result) : null;
  }

  const result = await db
    .selectFrom('app.financeAccounts')
    .selectAll()
    .where('id', '=', accountId)
    .limit(1)
    .executeTakeFirst();
  return result ? withBalance(result) : null;
}

export async function updateAccount(input: UpdateAccountInput): Promise<AccountWithBalance | null> {
  const existing = await getAccountById(input.id, input.userId);
  if (!existing) {
    return null;
  }

  const nextName = input.name ?? existing.name;
  const nextType = input.accountType ?? existing.accountType;

  const result = await db
    .updateTable('app.financeAccounts')
    .set({
      name: nextName,
      accountType: nextType,
      metadata: input.metadata ?? existing.metadata,
      updatedAt: new Date(),
    })
    .where('id', '=', input.id)
    .where('userId', '=', existing.userId)
    .returningAll()
    .executeTakeFirst();

  return result ? withBalance(result) : null;
}

export async function deleteAccount(accountId: string, userId?: string): Promise<boolean> {
  if (userId) {
    const result = await db
      .deleteFrom('app.financeAccounts')
      .where('id', '=', accountId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return getAffectedRows(result) > 0;
  }

  const result = await db
    .deleteFrom('app.financeAccounts')
    .where('id', '=', accountId)
    .executeTakeFirst();
  return getAffectedRows(result) > 0;
}

export async function deleteEmptyAccount(
  accountId: string,
  userId: string,
): Promise<{ account: { id: string; name: string } | null; transactionCount: number }> {
  return db.transaction().execute(async (trx) => {
    const account = await trx
      .selectFrom('app.financeAccounts')
      .select(['id', 'name'])
      .where('id', '=', accountId)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!account) return { account: null, transactionCount: 0 };

    const count = await trx
      .selectFrom('app.financeTransactions')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('userId', '=', userId)
      .where('accountId', '=', accountId)
      .executeTakeFirst();
    const transactionCount = Number(count?.count ?? 0);
    if (transactionCount > 0) return { account: null, transactionCount };

    const deleted = await trx
      .deleteFrom('app.financeAccounts')
      .where('id', '=', accountId)
      .where('userId', '=', userId)
      .returning(['id', 'name'])
      .executeTakeFirst();
    return { account: deleted ?? null, transactionCount: 0 };
  });
}

export interface AccountImportSnapshot {
  id: string;
  name: string;
  mask: string | null;
  csvImportKey: string | null;
}

export async function listImportAccountSnapshots(userId: string): Promise<AccountImportSnapshot[]> {
  return accountsForUser(userId).select(['id', 'name', 'mask', 'csvImportKey']).execute();
}

export async function countOwnedAccounts(userId: string, accountIds: string[]): Promise<number> {
  const uniqueIds = [...new Set(accountIds)];
  if (uniqueIds.length === 0) return 0;
  const rows = await db
    .selectFrom('app.financeAccounts')
    .select('id')
    .where('userId', '=', userId)
    .where('id', 'in', uniqueIds)
    .execute();
  return rows.length;
}

export async function getAccountsForInstitution(
  institutionId: string,
  userId: string,
): Promise<AccountWithBalance[]> {
  const accounts = await db
    .selectFrom('app.financeAccounts')
    .selectAll()
    .where('userId', '=', userId)
    .where('institutionId', '=', institutionId)
    .orderBy('name', 'asc')
    .orderBy('id', 'asc')
    .execute();

  return withBalances(accounts);
}

export async function upsertAccount(input: UpsertAccountInput): Promise<AccountWithBalance> {
  if (!input.name) {
    throw new Error('upsertAccount requires name');
  }

  return createAccount({
    userId: input.userId,
    name: input.name,
    currencyCode: input.currencyCode,
    ...(input.id !== undefined ? { id: input.id } : {}),
    ...(input.accountType ? { accountType: input.accountType } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  });
}

export interface AccountSummary {
  accountId: string;
  accountName: string;
  allowedCurrencies: string[];
  status: string;
  transactionCount: number;
  excludedCount: number;
  totals: Array<{ currencyCode: string; sumAmount: number }>;
  minPostedOn: string | null;
  maxPostedOn: string | null;
}

export interface AccountSummaries {
  summaries: AccountSummary[];
  totalCount: number;
}

export async function getAccountSummaries(
  userId: string,
  options?: { accountId?: string; includeClosed?: boolean },
): Promise<AccountSummaries> {
  const includeClosed = options?.includeClosed ?? true;
  let accountQuery = db
    .selectFrom('app.financeAccounts')
    .select(['id', 'name', 'allowedCurrencies', 'currencyCode', 'lifecycleStatus'])
    .where('userId', '=', userId);
  if (!includeClosed) {
    accountQuery = accountQuery.where('lifecycleStatus', '!=', 'closed');
  }
  if (options?.accountId) {
    accountQuery = accountQuery.where('id', '=', options.accountId);
  }
  accountQuery = accountQuery.orderBy('name', 'asc').orderBy('id', 'asc');
  const accounts = await accountQuery.execute();

  const accountIds = accounts.map((account) => account.id);
  const totals = new Map<string, Array<{ currencyCode: string; sumAmount: number }>>();
  const counts = new Map<string, { count: number; min: string | null; max: string | null }>();
  const excluded = new Map<string, number>();

  if (accountIds.length > 0) {
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select((eb) => [
        'accountId',
        'currencyCode',
        eb.fn.countAll<number>().as('txCount'),
        eb.fn.sum<number>('amount').as('sumAmount'),
        eb.fn.min('postedOn').as('minPostedOn'),
        eb.fn.max('postedOn').as('maxPostedOn'),
      ])
      .where('userId', '=', userId)
      .where('accountId', 'in', accountIds)
      .groupBy(['accountId', 'currencyCode'])
      .execute();

    for (const row of rows) {
      const currencyTotals = totals.get(row.accountId) ?? [];
      currencyTotals.push({
        currencyCode: row.currencyCode,
        sumAmount: Number(row.sumAmount ?? 0),
      });
      totals.set(row.accountId, currencyTotals);

      const accountCount = counts.get(row.accountId) ?? { count: 0, min: null, max: null };
      accountCount.count += Number(row.txCount);
      if (
        row.minPostedOn !== null &&
        (accountCount.min === null || row.minPostedOn < accountCount.min)
      ) {
        accountCount.min = row.minPostedOn;
      }
      if (
        row.maxPostedOn !== null &&
        (accountCount.max === null || row.maxPostedOn > accountCount.max)
      ) {
        accountCount.max = row.maxPostedOn;
      }
      counts.set(row.accountId, accountCount);
    }

    const excludedRows = await db
      .selectFrom('app.financeTransactions')
      .select((eb) => ['accountId', eb.fn.countAll<number>().as('excludedCount')])
      .where('userId', '=', userId)
      .where('accountId', 'in', accountIds)
      .where('excluded', '=', true)
      .groupBy('accountId')
      .execute();
    for (const row of excludedRows) {
      excluded.set(row.accountId, Number(row.excludedCount));
    }
  }

  const summaries = accounts.map((account) => ({
    accountId: account.id,
    accountName: account.name,
    allowedCurrencies: normalizeAllowedCurrencies(
      account.currencyCode,
      account.allowedCurrencies ?? [],
    ),
    status: account.lifecycleStatus,
    transactionCount: counts.get(account.id)?.count ?? 0,
    excludedCount: excluded.get(account.id) ?? 0,
    totals: (totals.get(account.id) ?? []).sort((a, b) =>
      a.currencyCode.localeCompare(b.currencyCode),
    ),
    minPostedOn: counts.get(account.id)?.min ?? null,
    maxPostedOn: counts.get(account.id)?.max ?? null,
  }));

  return { summaries, totalCount: summaries.length };
}

export type AccountUpdateReason =
  | 'currency_immutable'
  | 'identity_conflict'
  | 'identity_requires_provider'
  | 'invalid_name'
  | 'invalid_status_transition'
  | 'name_conflict'
  | 'unknown_account';

export interface AccountUpdateInput {
  name?: string;
  institution?: string | null;
  mask?: string | null;
  provider?: string | null;
  providerAccountId?: string | null;
  accountType?: string;
  status?: string;
  currencyCode?: string;
  allowedCurrencies?: string[];
  includeInNetWorth?: boolean;
}

export interface AccountUpdateResult {
  id: string | null;
  name: string | null;
  currencyCode: string | null;
  allowedCurrencies: string[] | null;
  status: string | null;
  includeInNetWorth: boolean | null;
  updated: boolean;
  changes: Record<string, [string | null, string | null]>;
  reason: AccountUpdateReason | null;
}

function accountRefusal(reason: AccountUpdateReason): AccountUpdateResult {
  return {
    id: null,
    name: null,
    currencyCode: null,
    allowedCurrencies: null,
    status: null,
    includeInNetWorth: null,
    updated: false,
    changes: {},
    reason,
  };
}

export async function applyAccountUpdate(
  userId: string,
  accountId: string,
  input: AccountUpdateInput,
  options?: { dryRun?: boolean },
): Promise<AccountUpdateResult> {
  const existing = await db
    .selectFrom('app.financeAccounts as a')
    .leftJoin('app.financeInstitutions as i', 'i.id', 'a.institutionId')
    .select([
      'a.id',
      'a.name',
      'a.currencyCode',
      'a.allowedCurrencies',
      'a.lifecycleStatus',
      'a.accountType',
      'a.mask',
      'a.provider',
      'a.providerAccountId',
      'a.includeInNetWorth',
      'a.institutionId',
      'i.name as institutionName',
    ])
    .where('a.id', '=', accountId)
    .where('a.userId', '=', userId)
    .limit(1)
    .executeTakeFirst();
  if (!existing) return accountRefusal('unknown_account');

  if (
    input.currencyCode !== undefined &&
    input.currencyCode.toUpperCase() !== existing.currencyCode.toUpperCase()
  ) {
    return accountRefusal('currency_immutable');
  }

  let nextName = existing.name;
  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) return accountRefusal('invalid_name');
    nextName = trimmed;
  }

  const nextStatus = input.status ?? existing.lifecycleStatus;
  const nextAccountType = input.accountType ?? existing.accountType;
  const nextIncludeInNetWorth = input.includeInNetWorth ?? existing.includeInNetWorth;
  const nextMask = input.mask === undefined ? existing.mask : input.mask;
  let nextProvider = existing.provider;
  let nextProviderAccountId = existing.providerAccountId;
  if (input.provider !== undefined) {
    nextProvider = input.provider?.trim().toLowerCase() || null;
  }
  if (input.providerAccountId !== undefined) {
    nextProviderAccountId = input.providerAccountId?.trim() || null;
  }
  if (nextProviderAccountId !== null && nextProvider === null) {
    return accountRefusal('identity_requires_provider');
  }
  const existingAllowedCurrencies = normalizeAllowedCurrencies(
    existing.currencyCode,
    existing.allowedCurrencies ?? [],
  );
  const nextAllowedCurrencies = normalizeAllowedCurrencies(
    existing.currencyCode,
    input.allowedCurrencies ?? existing.allowedCurrencies ?? [],
  );

  let nextInstitutionId = existing.institutionId;
  let nextInstitutionName = existing.institutionName;
  if (input.institution !== undefined) {
    const requested = input.institution?.trim() ?? '';
    if (!requested) {
      nextInstitutionId = null;
      nextInstitutionName = null;
    } else {
      const institution = await ensureInstitutionExists(requested);
      nextInstitutionId = institution.id;
      nextInstitutionName = institution.name;
    }
  }

  if (nextName !== existing.name) {
    const clash = await db
      .selectFrom('app.financeAccounts')
      .select('id')
      .where('userId', '=', userId)
      .where('id', '!=', accountId)
      .where(sql<boolean>`lower(name) = lower(${nextName})`)
      .limit(1)
      .executeTakeFirst();
    if (clash) return accountRefusal('name_conflict');
  }

  if (
    nextProviderAccountId !== null &&
    (nextProvider !== existing.provider || nextProviderAccountId !== existing.providerAccountId)
  ) {
    const clash = await db
      .selectFrom('app.financeAccounts')
      .select('id')
      .where('userId', '=', userId)
      .where('id', '!=', accountId)
      .where('provider', '=', nextProvider)
      .where('providerAccountId', '=', nextProviderAccountId)
      .limit(1)
      .executeTakeFirst();
    if (clash) return accountRefusal('identity_conflict');
  }

  const changes: Record<string, [string | null, string | null]> = {};
  if (nextName !== existing.name) changes.name = [existing.name, nextName];
  if (JSON.stringify(nextAllowedCurrencies) !== JSON.stringify(existingAllowedCurrencies)) {
    changes.allowedCurrencies = [
      existingAllowedCurrencies.join(','),
      nextAllowedCurrencies.join(','),
    ];
  }
  if (nextAccountType !== existing.accountType) {
    changes.accountType = [existing.accountType, nextAccountType];
  }
  if (nextStatus !== existing.lifecycleStatus) {
    changes.status = [existing.lifecycleStatus, nextStatus];
  }
  if (nextIncludeInNetWorth !== existing.includeInNetWorth) {
    changes.includeInNetWorth = [String(existing.includeInNetWorth), String(nextIncludeInNetWorth)];
  }
  if ((nextMask ?? null) !== (existing.mask ?? null)) {
    changes.accountNumber = [existing.mask, nextMask ?? null];
  }
  if (nextInstitutionId !== existing.institutionId) {
    changes.institution = [existing.institutionName, nextInstitutionName];
  }
  if (nextProvider !== existing.provider) {
    changes.provider = [existing.provider, nextProvider];
  }
  if (nextProviderAccountId !== existing.providerAccountId) {
    changes.providerAccountId = [existing.providerAccountId, nextProviderAccountId];
  }

  const result: AccountUpdateResult = {
    id: existing.id,
    name: nextName,
    currencyCode: existing.currencyCode,
    allowedCurrencies: nextAllowedCurrencies,
    status: nextStatus,
    includeInNetWorth: nextIncludeInNetWorth,
    updated: Object.keys(changes).length > 0,
    changes,
    reason: null,
  };
  if (!result.updated || options?.dryRun) return result;

  if (
    existing.provider === 'plaid' &&
    existing.providerAccountId !== null &&
    nextProviderAccountId !== existing.providerAccountId
  ) {
    await releaseProviderIds(userId, accountId);
  }
  await db
    .updateTable('app.financeAccounts')
    .set({
      name: nextName,
      allowedCurrencies: nextAllowedCurrencies,
      accountType: nextAccountType,
      lifecycleStatus: nextStatus,
      includeInNetWorth: nextIncludeInNetWorth,
      mask: nextMask,
      provider: nextProvider,
      providerAccountId: nextProviderAccountId,
      institutionId: nextInstitutionId,
    })
    .where('id', '=', accountId)
    .where('userId', '=', userId)
    .execute();

  return result;
}
