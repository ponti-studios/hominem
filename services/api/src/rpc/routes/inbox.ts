import { db, sql } from '@hominem/db/core';
import { Hono } from 'hono';

import { InboxPinInputSchema, InboxQuerySchema } from '../../schemas/inbox.schema';
import { NotFoundError } from '../errors';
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

type SidebarRow = {
  kind: 'note' | 'chat';
  id: string;
  title: string | null;
  updatedAt: string;
};

// The sidebar shows this many recent chats and notes, pins aside.
const SIDEBAR_RECENT_LIMIT = 10;

export const inboxRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  // What the sidebar needs in one read: everything pinned, then the newest chats and notes
  // that are not pinned. A pinned item shows once, in Pinned.
  .get('/sidebar', async (c) => {
    const userId = c.get('auth')!.userId;
    const [pinned, chats, notes] = await Promise.all([
      sql<SidebarRow>`
        select * from (
          select 'chat' as "kind", c.id as "id", c.title as "title",
            c.last_message_at as "updatedAt", p.pinned_at as "pinnedAt"
          from app.inbox_pins p
          join app.chats c on c.id = p.chat_id
          where p.owner_userid = ${userId} and c.owner_userid = ${userId}
            and c.archived_at is null
          union all
          select 'note', n.id, n.title, n.updatedat, p.pinned_at
          from app.inbox_pins p
          join app.notes n on n.id = p.note_id
          where p.owner_userid = ${userId} and n.owner_userid = ${userId}
        ) as pins
        order by "pinnedAt" desc, "id" desc
      `.execute(db),
      sql<SidebarRow>`
        select 'chat' as "kind", c.id as "id", c.title as "title",
          c.last_message_at as "updatedAt"
        from app.chats c
        where c.owner_userid = ${userId} and c.archived_at is null
          and not exists (select 1 from app.inbox_pins p where p.chat_id = c.id)
        order by c.last_message_at desc, c.id desc
        limit ${SIDEBAR_RECENT_LIMIT}
      `.execute(db),
      sql<SidebarRow>`
        select 'note' as "kind", n.id as "id", n.title as "title",
          n.updatedat as "updatedAt"
        from app.notes n
        where n.owner_userid = ${userId}
          and not exists (select 1 from app.inbox_pins p where p.note_id = n.id)
        order by n.updatedat desc, n.id desc
        limit ${SIDEBAR_RECENT_LIMIT}
      `.execute(db),
    ]);
    const toItem = ({ kind, id, title, updatedAt }: SidebarRow) => ({
      kind,
      id,
      title,
      updatedAt,
    });
    return c.json({
      pinned: pinned.rows.map(toItem),
      chats: chats.rows.map(toItem),
      notes: notes.rows.map(toItem),
    });
  })
  // Pin or unpin one chat or note. Pinning twice or unpinning something unpinned is fine.
  .post('/pin', zValidator('json', InboxPinInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { kind, id, pinned } = c.req.valid('json');
    const result =
      kind === 'chat'
        ? pinned
          ? await sql<{ found: number }>`
              with target as (
                select id from app.chats where id = ${id} and owner_userid = ${userId}
              ), added as (
                insert into app.inbox_pins (owner_userid, chat_id)
                select ${userId}, id from target
                on conflict do nothing
              )
              select count(*)::int as "found" from target
            `.execute(db)
          : await sql<{ found: number }>`
              with target as (
                select id from app.chats where id = ${id} and owner_userid = ${userId}
              ), removed as (
                delete from app.inbox_pins
                where owner_userid = ${userId} and chat_id in (select id from target)
              )
              select count(*)::int as "found" from target
            `.execute(db)
        : pinned
          ? await sql<{ found: number }>`
              with target as (
                select id from app.notes where id = ${id} and owner_userid = ${userId}
              ), added as (
                insert into app.inbox_pins (owner_userid, note_id)
                select ${userId}, id from target
                on conflict do nothing
              )
              select count(*)::int as "found" from target
            `.execute(db)
          : await sql<{ found: number }>`
              with target as (
                select id from app.notes where id = ${id} and owner_userid = ${userId}
              ), removed as (
                delete from app.inbox_pins
                where owner_userid = ${userId} and note_id in (select id from target)
              )
              select count(*)::int as "found" from target
            `.execute(db);
    if (!result.rows[0]?.found) {
      throw new NotFoundError(kind === 'chat' ? 'Chat' : 'Note', { id });
    }
    return c.json({ id, kind, pinned });
  })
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
