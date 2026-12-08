import { randomUUID } from 'node:crypto';

import { sql } from 'kysely';

import type { DbHandle, TransactionHandle } from '../../transaction';
import { FinanceCategoryRepository } from './category.repository';

/** Category rulebooks, and the writes that file a transaction under a category. */
export const FinanceRulingRepository = {
  async applyClassification(
    handle: TransactionHandle,
    userId: string,
    transactionId: string,
    category: string,
    /** Replaces the transaction's tags. Leave it out to keep them. */
    tags?: string[],
  ) {
    const categoryRow = await FinanceCategoryRepository.findOrCreate(handle, userId, category);
    const tagIds: string[] = [];
    for (const name of tags ?? []) {
      let tag = await handle
        .selectFrom('app.tags')
        .select('id')
        .where('ownerUserid', '=', userId)
        .where(sql<boolean>`lower(name) = lower(${name})`)
        .executeTakeFirst();
      if (!tag) {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const path = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        tag = await handle
          .insertInto('app.tags')
          .values({ id: randomUUID(), ownerUserid: userId, name, slug, path })
          .returning('id')
          .executeTakeFirstOrThrow();
      }
      tagIds.push(tag.id);
    }
    // A person picked this classification (a bulk edit), so it's theirs now.
    await handle
      .updateTable('app.financeTransactions')
      .set({ categoryId: categoryRow.id, categorySetBy: 'person' })
      .where('userId', '=', userId)
      .where('id', '=', transactionId)
      .executeTakeFirstOrThrow();
    if (!tags) return categoryRow.id;
    const removed = await handle
      .deleteFrom('app.tagAssignments')
      .where('entityTable', '=', sql<string>`'app.finance_transactions'::regclass`)
      .where('entityId', '=', transactionId)
      .executeTakeFirst();
    for (const tagId of tagIds)
      await handle
        .insertInto('app.tagAssignments')
        .values({
          id: randomUUID(),
          tagId,
          entityTable: 'app.finance_transactions',
          entityId: transactionId,
        })
        .execute();
    if (tagIds.length > 0 || removed.numDeletedRows > 0n) {
      await handle
        .updateTable('app.financeTransactions')
        .set({ tagsSetBy: 'person' })
        .where('userId', '=', userId)
        .where('id', '=', transactionId)
        .executeTakeFirstOrThrow();
    }
    return categoryRow.id;
  },

  async listOptions(handle: DbHandle, userId: string) {
    const [categories, tags] = await Promise.all([
      handle
        .selectFrom('app.financeCategories')
        .select(['id', 'name'])
        .where('userId', '=', userId)
        .orderBy('name', 'asc')
        .orderBy('id', 'asc')
        .execute(),
      handle
        .selectFrom('app.tags')
        .select(['id', 'name'])
        .where('ownerUserid', '=', userId)
        .orderBy('name', 'asc')
        .orderBy('id', 'asc')
        .execute(),
    ]);
    return {
      categories: categories
        .filter(
          (category) => !['uncategorized', 'adjustment'].includes(category.name.toLowerCase()),
        )
        .map(({ id, name }) => ({ id, name })),
      tags: tags.map(({ id, name }) => ({ id, name })),
    };
  },
  async saveReferenceRulebook(
    handle: DbHandle,
    userId: string,
    fingerprint: string,
    contents: unknown,
  ) {
    const row = await handle
      .insertInto('app.financeRulingRulebooks')
      .values({
        userId,
        fingerprint,
        source: 'reference',
        contents: sql`${JSON.stringify(contents)}::jsonb`,
      })
      .onConflict((conflict) =>
        conflict.columns(['userId', 'fingerprint']).doUpdateSet({
          source: 'reference',
          contents: sql`${JSON.stringify(contents)}::jsonb`,
        }),
      )
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  },
  async saveLiveRulebook(handle: DbHandle, userId: string, fingerprint: string, contents: unknown) {
    const row = await handle
      .insertInto('app.financeRulingRulebooks')
      .values({
        userId,
        fingerprint,
        source: 'live',
        contents: sql`${JSON.stringify(contents)}::jsonb`,
      })
      .onConflict((conflict) =>
        conflict.columns(['userId', 'fingerprint']).doUpdateSet({
          source: 'live',
          contents: sql`${JSON.stringify(contents)}::jsonb`,
        }),
      )
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  },
  async latestRulebook(handle: DbHandle, userId: string) {
    const row = await handle
      .selectFrom('app.financeRulingRulebooks')
      .select(['fingerprint', 'contents'])
      .where('userId', '=', userId)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .executeTakeFirst();
    return row ?? null;
  },
};
