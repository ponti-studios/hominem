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

// The per-owner lock lasts until commit, so a second creator waits and then finds our row.
async function createLocked(
  trx: TransactionHandle,
  userId: string,
  name: string,
): Promise<FinanceCategoryUpsert> {
  await sql`select pg_advisory_xact_lock(hashtextextended(${`finance-categories:${userId}`}, 0))`.execute(
    trx,
  );
  const existing = await findByName(trx, userId, name);
  if (existing) return { ...existing, created: false };
  const row = await trx
    .insertInto('app.financeCategories')
    .values({ userId, name })
    .returning(['id', 'name'])
    .executeTakeFirstOrThrow();
  return { ...row, created: true };
}

export const FinanceCategoryRepository = {
  findByName,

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
