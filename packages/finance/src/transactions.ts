import crypto from 'node:crypto';

import type { DbHandle, Selectable } from '@hominem/db/core';
import { db } from '@hominem/db/core';
import { ValidationError } from '@hominem/db/errors';
import type { AppFinanceTransactions, DB } from '@hominem/db/types';
import { sql, type Insertable, type SqlBool, type Transaction, type Updateable } from 'kysely';
import z from 'zod';

import { FINANCE_TRANSACTION_ENTITY_TYPE } from './contracts';
import { ledgerCompositeKey } from './import/copilot-sign';
import { COPILOT_PROVIDER } from './import/types';
import { refreshTransactionMoney } from './transaction-money';
import { getAffectedRows, sqlValueList, toNumber } from './utils';

type TransactionRow = Selectable<AppFinanceTransactions>;
type CreateTransactionInput = Partial<Insertable<AppFinanceTransactions>> & {
  userId: string;
  accountId: string;
  amount: number | string;
  currencyCode: string;
};
type UpdateTransactionInput = Partial<
  Pick<
    Updateable<AppFinanceTransactions>,
    'amount' | 'description' | 'postedOn' | 'accountId' | 'merchantName'
  >
>;

export const financeTransactionQueryContractSchema = z.object({
  userId: z.uuid(),
  accountId: z.uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
  tagIds: z.array(z.uuid()).optional(),
  tagNames: z.array(z.string().min(1)).optional(),
});

export type FinanceTransactionQueryContract = z.infer<typeof financeTransactionQueryContractSchema>;

export async function queryTransactions(userId: string): Promise<TransactionRow[]> {
  return queryTransactionsByContract({ userId });
}

/** Copilot-sourced external ids already in the ledger for one user. */
export async function listCopilotExternalIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .selectFrom('app.financeTransactions')
    .select('externalId')
    .where('userId', '=', userId)
    .where('source', '=', COPILOT_PROVIDER)
    .where('externalId', 'is not', null)
    .execute();
  return new Set(rows.flatMap((row) => (row.externalId ? [row.externalId] : [])));
}

/**
 * Every ledger row's composite identity for one user, for cross-source
 * import dedup. Canonicalized identically to the import planner's keys so
 * a fresh export can never re-import a row the books already hold.
 */
export async function listTransactionCompositeKeys(userId: string): Promise<Set<string>> {
  const rows = await db
    .selectFrom('app.financeTransactions')
    .select(['accountId', 'postedOn', 'amount', 'description'])
    .where('userId', '=', userId)
    .execute();
  return new Set(
    rows.map((row) => ledgerCompositeKey(row.accountId, row.postedOn, row.amount, row.description)),
  );
}

export async function queryTransactionsByContract(input: {
  userId: string;
  accountId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
  tagIds?: string[];
  tagNames?: string[];
}): Promise<TransactionRow[]> {
  const parsed = financeTransactionQueryContractSchema.parse({
    userId: input.userId,
    accountId: input.accountId,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    limit: input.limit ?? 50,
    offset: input.offset ?? 0,
    tagIds: input.tagIds,
    tagNames: input.tagNames,
  });

  const tagIds = parsed.tagIds ?? [];
  const tagNames = parsed.tagNames ?? [];
  let query = db
    .selectFrom('app.financeTransactions as t')
    .selectAll()
    .where('t.userId', '=', parsed.userId);

  if (parsed.accountId) {
    query = query.where('t.accountId', '=', parsed.accountId);
  }
  if (parsed.dateFrom) {
    query = query.where('t.postedOn', '>=', parsed.dateFrom);
  }
  if (parsed.dateTo) {
    query = query.where('t.postedOn', '<=', parsed.dateTo);
  }

  if (tagIds.length > 0 && tagNames.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (
        select 1
        from app.tag_assignments ti_filter
        join app.tags tg_filter
          on tg_filter.id = ti_filter.tag_id
         and tg_filter.owner_userid = ${parsed.userId}
        where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass
          and ti_filter.entity_id = t.id
          and (
            ti_filter.tag_id in (${sqlValueList(tagIds)})
            or tg_filter.name in (${sqlValueList(tagNames)})
          )
      )`,
    );
  } else if (tagIds.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (
        select 1
        from app.tag_assignments ti_filter
        join app.tags tg_filter
          on tg_filter.id = ti_filter.tag_id
         and tg_filter.owner_userid = ${parsed.userId}
        where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass
          and ti_filter.entity_id = t.id
          and ti_filter.tag_id in (${sqlValueList(tagIds)})
      )`,
    );
  } else if (tagNames.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (
        select 1
        from app.tag_assignments ti_filter
        join app.tags tg_filter
          on tg_filter.id = ti_filter.tag_id
         and tg_filter.owner_userid = ${parsed.userId}
        where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass
          and ti_filter.entity_id = t.id
          and tg_filter.name in (${sqlValueList(tagNames)})
      )`,
    );
  }

  return query
    .orderBy('t.postedOn', 'desc')
    .orderBy('t.id', 'desc')
    .limit(parsed.limit)
    .offset(parsed.offset)
    .execute();
}

export async function replaceTransactionTags(
  transactionId: string,
  userId: string,
  tagIds: string[],
  /** Join the caller's transaction, so a check it made stays true while the tags change. */
  within?: Transaction<DB>,
): Promise<string[]> {
  const uniqueTagIds = [...new Set(tagIds)];
  const replace = async (trx: Transaction<DB>) => {
    const ownershipResult = await trx
      .selectFrom('app.financeTransactions')
      .select('id')
      .where('id', '=', transactionId)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!ownershipResult) return [];
    if (uniqueTagIds.length > 0) {
      const validTagResult = await trx
        .selectFrom('app.tags')
        .select('id')
        .where('ownerUserid', '=', userId)
        .where(sql<SqlBool>`id in (${sqlValueList(uniqueTagIds)})`)
        .execute();
      const validIds = new Set(validTagResult.map((row) => row.id));
      if (validIds.size !== uniqueTagIds.length) {
        throw new ValidationError('One or more tags were not found.');
      }
    }
    await trx
      .deleteFrom('app.tagAssignments')
      .where('entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
      .where('entityId', '=', transactionId)
      .execute();
    for (const tagId of uniqueTagIds) {
      await trx
        .insertInto('app.tagAssignments')
        .values({
          id: crypto.randomUUID(),
          tagId,
          entityTable: FINANCE_TRANSACTION_ENTITY_TYPE,
          entityId: transactionId,
        })
        .execute();
    }
    return uniqueTagIds;
  };
  return within ? replace(within) : db.transaction().execute(replace);
}

export async function getTransactionTagIds(
  transactionId: string,
  userId: string,
  executor: DbHandle = db,
): Promise<string[]> {
  const result = await executor
    .selectFrom('app.tagAssignments as ti')
    .innerJoin('app.tags as tg', (join) =>
      join.onRef('tg.id', '=', 'ti.tagId').on('tg.ownerUserid', '=', userId),
    )
    .select('ti.tagId')
    .where('ti.entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
    .where('ti.entityId', '=', transactionId)
    .orderBy('ti.tagId', 'asc')
    .execute();
  return result.map((row) => row.tagId);
}

export async function createTransaction(input: CreateTransactionInput): Promise<TransactionRow> {
  const amount = toNumber(input.amount);

  const id = input.id ?? crypto.randomUUID();

  return db.transaction().execute(async (trx) => {
    await trx
      .insertInto('app.financeTransactions')
      // The input type is the table's columns, so spread it: nothing the caller passes gets dropped.
      .values({
        ...input,
        id,
        amount,
        transactionType: input.transactionType ?? (amount < 0 ? 'debit' : 'credit'),
        postedOn: input.postedOn ?? new Date().toISOString(),
      })
      .execute();
    await refreshTransactionMoney([id], trx);
    return trx
      .selectFrom('app.financeTransactions')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  });
}

export async function updateTransaction(
  id: string,
  userId: string,
  input: UpdateTransactionInput,
): Promise<TransactionRow | null> {
  const existing = await db
    .selectFrom('app.financeTransactions')
    .selectAll()
    .where('id', '=', id)
    .where('userId', '=', userId)
    .limit(1)
    .executeTakeFirst();
  if (!existing) {
    return null;
  }

  const nextAmount =
    input.amount !== undefined ? toNumber(input.amount) : toNumber(existing.amount);
  const nextDescription =
    input.description === undefined ? existing.description : input.description;
  const nextPostedOn = input.postedOn ?? existing.postedOn;
  const nextAccountId = input.accountId ?? existing.accountId;
  const nextMerchantName =
    input.merchantName === undefined ? existing.merchantName : input.merchantName;
  const nextType = nextAmount < 0 ? 'debit' : 'credit';

  return db.transaction().execute(async (trx) => {
    const updated = await trx
      .updateTable('app.financeTransactions')
      .set({
        amount: nextAmount,
        description: nextDescription,
        postedOn: nextPostedOn,
        accountId: nextAccountId,
        merchantName: nextMerchantName,
        transactionType: nextType,
      })
      .where('id', '=', id)
      .where('userId', '=', userId)
      .returning('id')
      .executeTakeFirst();
    if (!updated) return null;
    await refreshTransactionMoney([id], trx);
    return trx
      .selectFrom('app.financeTransactions')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  });
}

export async function deleteTransaction(id: string, userId?: string): Promise<boolean> {
  if (userId) {
    const result = await db
      .deleteFrom('app.financeTransactions')
      .where('id', '=', id)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return getAffectedRows(result) > 0;
  }

  const result = await db
    .deleteFrom('app.financeTransactions')
    .where('id', '=', id)
    .executeTakeFirst();
  return getAffectedRows(result) > 0;
}

export interface DeletedTransactionSnapshot {
  id: string;
  postedOn: string;
  accountId: string;
  description: string | null;
  amount: number;
  currencyCode: string;
}

export interface DeleteTransactionsResult {
  deleted: DeletedTransactionSnapshot[];
  notFound: string[];
}

/**
 * Hard-delete the caller's transactions by id. Returns a snapshot of each deleted row (the
 * operator's audit record) plus the ids that did not resolve — an unknown id is reported, not
 * fatal. Tag assignments for the deleted rows are removed too: they key on entity id and would
 * otherwise be left orphaned.
 */
export async function deleteTransactionsByIds(
  userId: string,
  ids: string[],
): Promise<DeleteTransactionsResult> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { deleted: [], notFound: [] };

  const rows = await db
    .selectFrom('app.financeTransactions')
    .select(['id', 'postedOn', 'accountId', 'description', 'amount', 'currencyCode'])
    .where('userId', '=', userId)
    .where('id', 'in', unique)
    .execute();

  if (rows.length > 0) {
    const found = rows.map((row) => row.id);
    await db
      .deleteFrom('app.tagAssignments')
      .where('entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
      .where('entityId', 'in', found)
      .execute();
    await db
      .deleteFrom('app.financeTransactions')
      .where('userId', '=', userId)
      .where('id', 'in', found)
      .execute();
  }

  const foundIds = new Set(rows.map((row) => row.id));
  return {
    deleted: rows.map((row) => ({
      id: row.id,
      postedOn: row.postedOn,
      accountId: row.accountId,
      description: row.description,
      amount: toNumber(row.amount),
      currencyCode: row.currencyCode,
    })),
    notFound: unique.filter((id) => !foundIds.has(id)),
  };
}

export async function insertTransaction(input: {
  id?: string;
  userId: string;
  accountId: string;
  amount: number | string;
  currencyCode: string;
  description: string | null;
  postedOn: string | Date;
  merchantName?: string | null;
  pending?: boolean;
  source?: string | null;
  externalId?: string;
}): Promise<TransactionRow> {
  const amount = typeof input.amount === 'string' ? Number.parseFloat(input.amount) : input.amount;
  const postedOn =
    input.postedOn instanceof Date ? input.postedOn.toISOString().slice(0, 10) : input.postedOn;
  const transactionType = amount < 0 ? 'debit' : 'credit';
  const id = input.id ?? crypto.randomUUID();

  return db.transaction().execute(async (trx) => {
    await trx
      .insertInto('app.financeTransactions')
      .values({
        id,
        userId: input.userId,
        accountId: input.accountId,
        amount,
        currencyCode: input.currencyCode,
        transactionType,
        description: input.description,
        merchantName: input.merchantName ?? null,
        postedOn,
        pending: input.pending ?? false,
        source: input.source ?? null,
        externalId: input.externalId ?? null,
      })
      .execute();
    await refreshTransactionMoney([id], trx);
    return trx
      .selectFrom('app.financeTransactions')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  });
}

export async function processTransactionsFromCSVBuffer(_input: {
  userId: string;
  accountId: string;
  csvBuffer: ArrayBuffer | Buffer;
}): Promise<{ imported: number; skipped: number }> {
  return { imported: 0, skipped: 0 };
}

export async function queryAnalyticsTransactionsByContract(input: {
  userId: string;
  accountId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
  tagIds?: string[];
  tagNames?: string[];
}): Promise<
  Array<{
    id: string;
    userId: string;
    accountId: string;
    amount: number;
    description: string | null;
    postedOn: Date | string | null;
    externalId: string | null;
    merchantName: string | null;
    currencyCode: string;
    classification: string;
  }>
> {
  const parsed = financeTransactionQueryContractSchema.parse({
    userId: input.userId,
    accountId: input.accountId,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    limit: input.limit ?? 200,
    offset: input.offset ?? 0,
    tagIds: input.tagIds,
    tagNames: input.tagNames,
  });

  const tagIds = parsed.tagIds ?? [];
  const tagNames = parsed.tagNames ?? [];
  let query = db
    .selectFrom('app.financeTransactions as t')
    .select([
      't.id',
      't.userId',
      't.accountId',
      't.amount',
      't.description',
      't.postedOn',
      't.externalId',
      't.merchantName',
      't.currencyCode',
      sql<string>`coalesce((select min(tg_tag.name) from app.tag_assignments ti_tag join app.tags tg_tag on tg_tag.id = ti_tag.tag_id and tg_tag.owner_userid = ${parsed.userId} where ti_tag.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass and ti_tag.entity_id = t.id), ${sql.lit('Uncategorized')})`.as(
        'classification',
      ),
    ])
    .where('t.userId', '=', parsed.userId)
    .where('t.excluded', '=', false);

  query = query.where('t.pending', '=', false);

  if (parsed.accountId) {
    query = query.where('t.accountId', '=', parsed.accountId);
  }
  if (parsed.dateFrom) {
    query = query.where('t.postedOn', '>=', parsed.dateFrom);
  }
  if (parsed.dateTo) {
    query = query.where('t.postedOn', '<=', parsed.dateTo);
  }

  if (tagIds.length > 0 && tagNames.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (select 1 from app.tag_assignments ti_filter join app.tags tg_filter on tg_filter.id = ti_filter.tag_id and tg_filter.owner_userid = ${parsed.userId} where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass and ti_filter.entity_id = t.id and (ti_filter.tag_id in (${sqlValueList(tagIds)}) or tg_filter.name in (${sqlValueList(tagNames)})))`,
    );
  } else if (tagIds.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (select 1 from app.tag_assignments ti_filter join app.tags tg_filter on tg_filter.id = ti_filter.tag_id and tg_filter.owner_userid = ${parsed.userId} where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass and ti_filter.entity_id = t.id and ti_filter.tag_id in (${sqlValueList(tagIds)}))`,
    );
  } else if (tagNames.length > 0) {
    query = query.where(
      sql<SqlBool>`exists (select 1 from app.tag_assignments ti_filter join app.tags tg_filter on tg_filter.id = ti_filter.tag_id and tg_filter.owner_userid = ${parsed.userId} where ti_filter.entity_table = ${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass and ti_filter.entity_id = t.id and tg_filter.name in (${sqlValueList(tagNames)}))`,
    );
  }

  const result = await query
    .orderBy('t.postedOn', 'desc')
    .orderBy('t.id', 'desc')
    .limit(parsed.limit)
    .offset(parsed.offset)
    .execute();

  return result.map((row) => ({
    id: row.id,
    userId: row.userId,
    accountId: row.accountId,
    amount: toNumber(row.amount),
    description: row.description,
    postedOn: row.postedOn,
    externalId: row.externalId,
    merchantName: row.merchantName,
    currencyCode: row.currencyCode,
    classification: row.classification,
  }));
}
