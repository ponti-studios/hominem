import { db, sql } from '@hominem/db/core';
import { Hono } from 'hono';

import { InboxQuerySchema } from '../../schemas/inbox.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

type InboxCursor = {
  updatedAt: string;
  id: string;
};

type InboxRow = {
  kind: 'note' | 'chat';
  id: string;
  entityId: string;
  title: string | null;
  preview: string | null;
  updatedAt: string;
};

function encodeInboxCursor(item: InboxRow): string {
  return Buffer.from(JSON.stringify({ updatedAt: item.updatedAt, id: item.id })).toString(
    'base64url',
  );
}

function decodeInboxCursor(cursor: string | undefined): InboxCursor | null {
  if (!cursor) {
    return null;
  }

  try {
    const parsed: InboxCursor = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof parsed.updatedAt !== 'string' || typeof parsed.id !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const inboxRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .get('/', zValidator('query', InboxQuerySchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const query = c.req.valid('query');
    const parsedLimit = query.limit ? Number.parseInt(query.limit, 10) : 50;
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;
    const cursor = decodeInboxCursor(query.cursor);
    // Pick the page first, then build previews for just those rows. Building them
    // in the union read every note's full text on each request, which took seconds.
    const after = (updatedAt: ReturnType<typeof sql>, id: ReturnType<typeof sql>) =>
      cursor
        ? sql`(${updatedAt}, ${id}) < (${cursor.updatedAt}::timestamptz, ${cursor.id})`
        : sql`true`;
    const { rows } = await sql<InboxRow>`
      with page as (
        select *
        from (
          (
            select
              'chat' as "kind",
              c.id as "id",
              c.title as "title",
              c.last_message_at as "updatedAt"
            from app.chats c
            where c.owner_userid = ${userId}
              and c.archived_at is null
              and ${after(sql`c.last_message_at`, sql`c.id`)}
            order by c.last_message_at desc, c.id desc
            limit ${limit + 1}
          )

          union all

          (
            select
              'note' as "kind",
              n.id as "id",
              n.title as "title",
              n.updatedat as "updatedAt"
            from app.notes n
            where n.owner_userid = ${userId}
              and ${after(sql`n.updatedat`, sql`n.id`)}
            order by n.updatedat desc, n.id desc
            limit ${limit + 1}
          )
        ) as newest
        order by "updatedAt" desc, "id" desc
        limit ${limit + 1}
      )
      select
        page."kind",
        page."id",
        page."id" as "entityId",
        page."title",
        left(coalesce(n.excerpt, n.content), 240) as "preview",
        page."updatedAt"
      from page
      left join app.notes n on page."kind" = 'note' and n.id = page."id"
      order by page."updatedAt" desc, page."id" desc
    `.execute(db);

    const items = rows.slice(0, limit);
    const lastItem = items.at(-1);
    const nextCursor = rows.length > limit && lastItem ? encodeInboxCursor(lastItem) : null;

    return c.json({
      items,
      nextCursor,
    });
  });
