import { sql } from 'kysely';

import { ValidationError } from '../../errors';
import type { DbHandle, TransactionHandle } from '../../transaction';

export interface FinanceCategoryUpsert {
  id: string;
  name: string;
  created: boolean;
}

async function findByName(
  handle: DbHandle,
  userId: string,
  name: string,
): Promise<{ id: string; name: string } | null> {
  const row = await handle
    .selectFrom('app.financeCategories')
    .select(['id', 'name'])
    .where('userId', '=', userId)
    .where(sql<boolean>`lower(btrim(name)) = lower(${name.trim()})`)
    .orderBy('createdAt')
    .orderBy('id')
    .limit(1)
    .executeTakeFirst();
  return row ?? null;
}

const isTransaction = (handle: DbHandle): handle is TransactionHandle => handle.isTransaction;

async function lockCategories(trx: TransactionHandle, userId: string) {
  await sql`select pg_advisory_xact_lock(hashtextextended(${`finance-categories:${userId}`}, 0))`.execute(
    trx,
  );
}

async function createLocked(
  trx: TransactionHandle,
  userId: string,
  name: string,
): Promise<FinanceCategoryUpsert> {
  await lockCategories(trx, userId);
  const existing = await findByName(trx, userId, name);
  if (existing) return { ...existing, created: false };
  const row = await trx
    .insertInto('app.financeCategories')
    .values({ userId, name })
    .returning(['id', 'name'])
    .executeTakeFirstOrThrow();
  return { ...row, created: true };
}

export type FinanceCategoryRename =
  | { reason: null; id: string; name: string }
  | { reason: 'unknown_category' }
  | { reason: 'name_taken' }
  | { reason: 'protected_category' };

export const FinanceCategoryRepository = {
  findByName,

  async rename(
    handle: DbHandle,
    userId: string,
    id: string,
    name: string,
  ): Promise<FinanceCategoryRename> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Category name is required');
    return handle.transaction().execute(async (trx) => {
      await lockCategories(trx, userId);
      const current = await trx
        .selectFrom('app.financeCategories')
        .select(['id', 'name'])
        .where('userId', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (!current) return { reason: 'unknown_category' };
      if (current.name.trim().toLowerCase() === 'uncategorized') {
        return { reason: 'protected_category' };
      }
      const taken = await trx
        .selectFrom('app.financeCategories')
        .select('id')
        .where('userId', '=', userId)
        .where('id', '!=', id)
        .where(sql<boolean>`lower(btrim(name)) = lower(${trimmed})`)
        .limit(1)
        .executeTakeFirst();
      if (taken && current.name.trim().toLowerCase() !== trimmed.toLowerCase()) {
        return { reason: 'name_taken' };
      }
      const row = await trx
        .updateTable('app.financeCategories')
        .set({ name: trimmed })
        .where('userId', '=', userId)
        .where('id', '=', id)
        .returning(['id', 'name'])
        .executeTakeFirstOrThrow();
      return { reason: null, ...row };
    });
  },

  async findOrCreate(
    handle: DbHandle,
    userId: string,
    name: string,
  ): Promise<FinanceCategoryUpsert> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Category name is required');
    const existing = await findByName(handle, userId, trimmed);
    if (existing) return { ...existing, created: false };
    if (isTransaction(handle)) return createLocked(handle, userId, trimmed);
    return handle.transaction().execute((trx) => createLocked(trx, userId, trimmed));
  },
};
