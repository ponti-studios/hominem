import { db } from '@hominem/db/core';

export async function listFinanceTags(userId: string) {
  const tags = await db
    .selectFrom('app.tags')
    .select(['id', 'ownerUserid', 'name', 'color'])
    .where('ownerUserid', '=', userId)
    .orderBy('name', 'asc')
    .orderBy('id', 'asc')
    .execute();

  return tags.map((tag) => ({
    id: tag.id,
    userId: tag.ownerUserid,
    name: tag.name,
    color: tag.color ?? null,
  }));
}
