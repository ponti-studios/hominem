import { db } from '@hominem/db/core';
import { ValidationError } from '@hominem/db/errors';
import { sql } from 'kysely';

import { toNumber } from './utils';

const TRANSFER_TYPE = 'transfer';
const DEFAULT_WINDOW_DAYS = 3;
const DEFAULT_MIN_AMOUNT = 20;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const CANDIDATE_CAP = 2000;
const GATE_ROW_CAP = 100;

export interface TransferPairLeg {
  transactionId: string;
  accountId: string;
  accountName: string;
  postedOn: string;
  description: string | null;
  amount: number;
  currencyCode: string;
  /** Already marked as a transfer before anyone answered, so undoing a "yes" leaves it so. */
  markedTransfer: boolean;
}

export interface TransferPair {
  absoluteAmount: number;
  /** Where the money left. */
  from: TransferPairLeg;
  /** Where the same amount landed. */
  to: TransferPairLeg;
}

export interface FindTransferPairsInput {
  userId: string;
  windowDays?: number;
  minAmount?: number;
  limit?: number;
}

export interface DuplicateGroup {
  accountId: string;
  accountName: string;
  postedOn: string;
  absoluteAmount: number;
  currencyCode: string;
  description: string;
  count: number;
}

export interface SignViolation {
  transactionId: string;
  accountId: string;
  transactionType: string;
  amount: number;
  currencyCode: string;
}

export interface EmptyAccount {
  accountId: string;
  accountName: string;
}

export interface ValidationGates {
  totalTransactions: number;
  orphanTransactions: number;
  accountsWithNoTransactions: EmptyAccount[];
  duplicateGroups: DuplicateGroup[];
  duplicateGroupCount: number;
  signViolations: SignViolation[];
  signViolationCount: number;
  uncategorizedTransactions: number;
}

function toDateOnly(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
}

/**
 * Money that left one account and landed in another, still counting as spending or income because
 * at least one side isn't marked as a transfer. These are questions for the person: linking the two
 * (yes) takes them out of both totals, dismissing them (no) means they're never asked again.
 *
 * Each transaction shows up at most once, with the match closest in date. Card purchases are never
 * asked about (paying a card off is, since the money arrives on the card). Pairs already linked,
 * dismissed, pending, excluded, or already marked as transfers on both sides have nothing to ask.
 */
export async function findTransferPairs(input: FindTransferPairsInput): Promise<TransferPair[]> {
  const windowDays = input.windowDays ?? DEFAULT_WINDOW_DAYS;
  const minAmount = input.minAmount ?? DEFAULT_MIN_AMOUNT;
  const limit = input.limit ?? DEFAULT_LIMIT;

  if (!Number.isInteger(windowDays) || windowDays < 0) {
    throw new ValidationError('windowDays must be a non-negative integer.');
  }
  if (!Number.isFinite(minAmount) || minAmount < 0) {
    throw new ValidationError('minAmount must be a non-negative number.');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
  }

  const rows = await db
    .selectFrom('app.financeTransactions as out')
    .innerJoin('app.financeAccounts as outAccount', (join) =>
      join.onRef('outAccount.id', '=', 'out.accountId').on('outAccount.userId', '=', input.userId),
    )
    .innerJoin('app.financeTransactions as into', (join) =>
      join.on('into.userId', '=', input.userId).on(sql<boolean>`"into".amount = -"out".amount`),
    )
    .innerJoin('app.financeAccounts as intoAccount', (join) =>
      join
        .onRef('intoAccount.id', '=', 'into.accountId')
        .on('intoAccount.userId', '=', input.userId),
    )
    .select([
      'out.id as outId',
      'out.accountId as outAccountId',
      'outAccount.name as outAccountName',
      'out.postedOn as outPostedOn',
      'out.description as outDescription',
      'out.amount as outAmount',
      'out.transactionType as outType',
      'into.id as intoId',
      'into.accountId as intoAccountId',
      'intoAccount.name as intoAccountName',
      'into.postedOn as intoPostedOn',
      'into.description as intoDescription',
      'into.amount as intoAmount',
      'into.transactionType as intoType',
      'out.currencyCode as currencyCode',
    ])
    .where('out.userId', '=', input.userId)
    // Money "leaving" a credit card is a purchase, not a transfer.
    .where(sql<boolean>`lower("out_account".account_type) not in ('credit', 'credit_card')`)
    .where(sql<boolean>`"out".amount <= ${-minAmount} and "out".amount < 0`)
    .whereRef('out.accountId', '!=', 'into.accountId')
    // The same figure in two currencies is two different amounts of money.
    .whereRef('out.currencyCode', '=', 'into.currencyCode')
    .where(sql<boolean>`abs("out".posted_on - "into".posted_on) <= ${windowDays}`)
    .where('out.pending', '=', false)
    .where('into.pending', '=', false)
    .where('out.excluded', '=', false)
    .where('into.excluded', '=', false)
    .where('out.counterpartId', 'is', null)
    .where('into.counterpartId', 'is', null)
    // A balance correction isn't money moving.
    .where(sql<boolean>`"out".transaction_type is distinct from 'adjustment'`)
    .where(sql<boolean>`"into".transaction_type is distinct from 'adjustment'`)
    .where(
      sql<boolean>`("out".transaction_type is distinct from ${TRANSFER_TYPE} or "into".transaction_type is distinct from ${TRANSFER_TYPE})`,
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('app.financeTransferDismissals as dismissal')
            .select('dismissal.userId')
            .where(sql<boolean>`dismissal.first_transaction_id = least("out".id, "into".id)`)
            .where(sql<boolean>`dismissal.second_transaction_id = greatest("out".id, "into".id)`),
        ),
      ),
    )
    .orderBy(sql`abs("out".posted_on - "into".posted_on)`)
    .orderBy('out.postedOn', 'desc')
    .orderBy('out.id')
    .orderBy('into.id')
    .limit(CANDIDATE_CAP)
    .execute();

  const taken = new Set<string>();
  const pairs: TransferPair[] = [];
  // Closest dates come first, so the first match a transaction gets is its best one.
  for (const row of rows) {
    if (taken.has(row.outId) || taken.has(row.intoId)) continue;
    taken.add(row.outId).add(row.intoId);
    pairs.push({
      absoluteAmount: Math.abs(toNumber(row.outAmount)),
      from: {
        transactionId: row.outId,
        accountId: row.outAccountId,
        accountName: row.outAccountName,
        postedOn: toDateOnly(row.outPostedOn),
        description: row.outDescription,
        amount: toNumber(row.outAmount),
        currencyCode: row.currencyCode,
        markedTransfer: row.outType === TRANSFER_TYPE,
      },
      to: {
        transactionId: row.intoId,
        accountId: row.intoAccountId,
        accountName: row.intoAccountName,
        postedOn: toDateOnly(row.intoPostedOn),
        description: row.intoDescription,
        amount: toNumber(row.intoAmount),
        currencyCode: row.currencyCode,
        markedTransfer: row.intoType === TRANSFER_TYPE,
      },
    });
  }

  return pairs.sort((a, b) => b.from.postedOn.localeCompare(a.from.postedOn)).slice(0, limit);
}

/**
 * Validation gates ported from the pfin build pipeline: referential
 * integrity, empty accounts, duplicate candidates (same account, date,
 * absolute amount, and case-insensitive description), sign consistency
 * (debits never positive, credits never negative), and category coverage.
 * A healthy ledger reads all zeros except the coverage count.
 */
export async function getValidationGates(userId: string): Promise<ValidationGates> {
  const coverage = await db
    .selectFrom('app.financeTransactions')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`sum(case when category_id is null then 1 else 0 end)`.as('uncategorized'),
    ])
    .where('userId', '=', userId)
    .executeTakeFirstOrThrow();

  const orphans = await db
    .selectFrom('app.financeTransactions as transaction')
    .leftJoin('app.financeAccounts as account', (join) =>
      join.onRef('account.id', '=', 'transaction.accountId').on('account.userId', '=', userId),
    )
    .select(sql<number>`count(*)`.as('count'))
    .where('transaction.userId', '=', userId)
    .where('account.id', 'is', null)
    .executeTakeFirstOrThrow();

  const emptyAccounts = await db
    .selectFrom('app.financeAccounts as account')
    .select(['account.id as accountId', 'account.name as accountName'])
    .where('account.userId', '=', userId)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('app.financeTransactions as transaction')
            .select('transaction.id')
            .whereRef('transaction.accountId', '=', 'account.id')
            .where('transaction.userId', '=', userId),
        ),
      ),
    )
    .orderBy('account.name', 'asc')
    .execute();

  const duplicateGroups = await db
    .selectFrom('app.financeTransactions as transaction')
    .innerJoin('app.financeAccounts as account', (join) =>
      join.onRef('account.id', '=', 'transaction.accountId').on('account.userId', '=', userId),
    )
    .select([
      'transaction.accountId as accountId',
      'account.name as accountName',
      'transaction.postedOn as postedOn',
      sql<number>`abs(transaction.amount)`.as('absoluteAmount'),
      'transaction.currencyCode as currencyCode',
      sql<string>`lower(transaction.description)`.as('description'),
      sql<number>`count(*)`.as('count'),
    ])
    .where('transaction.userId', '=', userId)
    .groupBy([
      'transaction.accountId',
      'account.name',
      'transaction.postedOn',
      sql`abs(transaction.amount)`,
      'transaction.currencyCode',
      sql`lower(transaction.description)`,
    ])
    .having(sql<boolean>`count(*) > 1`)
    .orderBy(sql`abs(transaction.amount)`, 'desc')
    .limit(GATE_ROW_CAP)
    .execute();

  const duplicateCount = await sql<{ count: number }>`
    select count(*) as count from (
      select 1
      from app.finance_transactions
      where user_id = ${userId}
      group by account_id, posted_on, abs(amount), currency_code, lower(description)
      having count(*) > 1
    ) duplicate_groups
  `.execute(db);

  const signViolations = await db
    .selectFrom('app.financeTransactions')
    .select(['id', 'accountId', 'transactionType', 'amount', 'currencyCode'])
    .where('userId', '=', userId)
    .where(
      sql<boolean>`((transaction_type = 'debit' and amount > 0) or (transaction_type = 'credit' and amount < 0))`,
    )
    .orderBy(sql`abs(amount)`, 'desc')
    .limit(GATE_ROW_CAP)
    .execute();

  const signViolationCount = await sql<{ count: number }>`
    select count(*) as count
    from app.finance_transactions
    where user_id = ${userId}
      and (
        (transaction_type = 'debit' and amount > 0)
        or (transaction_type = 'credit' and amount < 0)
      )
  `.execute(db);

  return {
    totalTransactions: Number(coverage.total),
    orphanTransactions: Number(orphans.count),
    accountsWithNoTransactions: emptyAccounts.map((entry) => ({
      accountId: entry.accountId,
      accountName: entry.accountName,
    })),
    duplicateGroups: duplicateGroups.map((entry) => ({
      accountId: entry.accountId,
      accountName: entry.accountName,
      postedOn: toDateOnly(entry.postedOn),
      absoluteAmount: toNumber(entry.absoluteAmount),
      currencyCode: entry.currencyCode,
      description: entry.description ?? '',
      count: Number(entry.count),
    })),
    duplicateGroupCount: Number(duplicateCount.rows[0]?.count ?? 0),
    signViolations: signViolations.map((entry) => ({
      transactionId: entry.id,
      accountId: entry.accountId,
      transactionType: entry.transactionType,
      amount: toNumber(entry.amount),
      currencyCode: entry.currencyCode,
    })),
    signViolationCount: Number(signViolationCount.rows[0]?.count ?? 0),
    uncategorizedTransactions: Number(coverage.uncategorized),
  };
}
