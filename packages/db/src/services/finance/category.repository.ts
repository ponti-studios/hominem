import { sql } from 'kysely';

import { ValidationError } from '../../errors';
import type { DbHandle, TransactionHandle } from '../../transaction';

export interface FinanceCategoryUpsert {
  id: string;
  name: string;
  created: boolean;
}

// Two names are the same category if they match ignoring case and surrounding spaces. If old
// duplicates exist, the oldest one wins so everybody lands on the same row.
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

// The per-owner lock lasts until commit, so a second writer waits and then sees our row.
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

  /**
   * Renames in place, so transactions, budgets and rules keep pointing at the same row. A name
   * another category already has is refused: that's a merge, not a rename. Shares the lock with
   * creation so neither can slip a duplicate past the other.
   */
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
      // Changing only the capitals of an existing duplicate is still allowed.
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

  /** The only way to create a finance category. Joins the caller's transaction if there is one. */
  async findOrCreate(
    handle: DbHandle,
    userId: string,
    name: string,
  ): Promise<FinanceCategoryUpsert> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Category name is required');
    // Most calls hit an existing category, so only lock when we might have to write.
    const existing = await findByName(handle, userId, trimmed);
    if (existing) return { ...existing, created: false };
    if (isTransaction(handle)) return createLocked(handle, userId, trimmed);
    return handle.transaction().execute((trx) => createLocked(trx, userId, trimmed));
  },
};
