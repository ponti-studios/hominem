import { db, sql } from '@hominem/db/core';
import { NotFoundError, ValidationError } from '@hominem/db/errors';
import { decodePageCursor, encodePageCursor, toPage } from '@hominem/db/services/pagination';

import type {
  AcceptMemberInviteInput,
  AddCollectionItemInput,
  CollectionDetail,
  CollectionItem,
  CollectionMember,
  CollectionSummary,
  CreateCollectionInput,
  DeleteCollectionInput,
  InviteMemberInput,
  LeaveCollectionInput,
  ListCollectionsInput,
  ListPendingInvitesInput,
  RemoveCollectionItemInput,
  RemoveMemberInput,
  UpdateCollectionInput,
  UpdateMemberRoleInput,
} from '../schemas/collections.schema';
import { ENTITY_TABLE_MAP, getEntityDisplayName, type EntityType } from './tags.service';

function toIso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type MemberRole = CollectionMember['role'];

function toMemberRole(value: string): MemberRole {
  switch (value) {
    case 'owner':
    case 'editor':
    case 'viewer':
      return value;
    default:
      throw new Error(`Unexpected collection member role: ${value}`);
  }
}

function entityTypeForTable(table: string): EntityType | undefined {
  switch (table) {
    case ENTITY_TABLE_MAP.people:
      return 'people';
    case ENTITY_TABLE_MAP.places:
      return 'places';
    case ENTITY_TABLE_MAP.possessions:
      return 'possessions';
    case ENTITY_TABLE_MAP.notes:
      return 'notes';
    case ENTITY_TABLE_MAP.travel_journeys:
      return 'travel_journeys';
    case ENTITY_TABLE_MAP.travel_journey_segments:
      return 'travel_journey_segments';
    case ENTITY_TABLE_MAP.travel_transport:
      return 'travel_transport';
    case ENTITY_TABLE_MAP.travel_stays:
      return 'travel_stays';
    case ENTITY_TABLE_MAP.travel_airports:
      return 'travel_airports';
    case ENTITY_TABLE_MAP.travel_ideas:
      return 'travel_ideas';
    case ENTITY_TABLE_MAP.residence:
      return 'residence';
    default:
      return undefined;
  }
}

function toVisibility(value: string): 'private' | 'shared' {
  switch (value) {
    case 'private':
    case 'shared':
      return value;
    default:
      throw new Error(`Unexpected collection visibility: ${value}`);
  }
}

const ROLE_RANK: Record<'owner' | 'editor' | 'viewer', number> = {
  viewer: 0,
  editor: 1,
  owner: 2,
};

/**
 * A collection is visible to its owner and to any member with an accepted invite.
 * Editing items needs at least `editor`; only the owner can invite/manage members.
 * Returns the caller's role, or null if they have no access.
 */
async function getAccessRole(
  userId: string,
  collectionId: string,
): Promise<'owner' | 'editor' | 'viewer' | null> {
  const collection = await db
    .selectFrom('app.collections')
    .select('ownerUserid')
    .where('id', '=', collectionId)
    .executeTakeFirst();

  if (!collection) return null;
  if (collection.ownerUserid === userId) return 'owner';

  const member = await db
    .selectFrom('app.collectionMembers')
    .select('role')
    .where('collectionId', '=', collectionId)
    .where('userId', '=', userId)
    .where('acceptedAt', 'is not', null)
    .executeTakeFirst();

  if (!member) return null;
  return toMemberRole(member.role);
}

function hasAtLeast(
  role: 'owner' | 'editor' | 'viewer' | null,
  minRole: 'owner' | 'editor' | 'viewer',
): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

/** Collections with their item count and collaborator flag, in one statement however many rows. */
function collectionSummaryQuery() {
  return db
    .selectFrom('app.collections as c')
    .selectAll('c')
    .select((eb) => [
      eb
        .selectFrom('app.collectionItems as item')
        .select((count) => count.fn.countAll<string>().as('count'))
        .whereRef('item.collectionId', '=', 'c.id')
        .as('itemCount'),
      eb
        .exists(
          eb
            .selectFrom('app.collectionMembers as other')
            .select('other.id')
            .whereRef('other.collectionId', '=', 'c.id')
            .whereRef('other.userId', '!=', 'c.ownerUserid')
            .where('other.acceptedAt', 'is not', null),
        )
        .as('hasCollaborator'),
    ]);
}

function toCollectionSummary(
  row: Awaited<ReturnType<ReturnType<typeof collectionSummaryQuery>['execute']>>[number],
): CollectionSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    visibility: toVisibility(row.visibility),
    shared: row.visibility === 'shared' || Boolean(row.hasCollaborator),
    itemCount: Number(row.itemCount),
    createdAt: toIso(row.createdat)!,
    updatedAt: toIso(row.updatedat)!,
  };
}

async function loadCollectionSummary(collectionId: string): Promise<CollectionSummary | null> {
  const row = await collectionSummaryQuery().where('c.id', '=', collectionId).executeTakeFirst();
  return row ? toCollectionSummary(row) : null;
}

export async function createCollection(ownerUserId: string, input: CreateCollectionInput) {
  const row = await db
    .insertInto('app.collections')
    .values({
      ownerUserid: ownerUserId,
      name: input.name,
      description: input.description ?? null,
      visibility: input.visibility,
    })
    .returning(['id'])
    .executeTakeFirstOrThrow();

  await db
    .insertInto('app.collectionMembers')
    .values({
      ownerUserid: ownerUserId,
      collectionId: row.id,
      userId: ownerUserId,
      role: 'owner',
      acceptedAt: new Date(),
    })
    .execute();

  const collection = await loadCollectionSummary(row.id);
  if (!collection) throw new Error('Failed to load created collection');
  return { collection };
}

export async function updateCollection(ownerUserId: string, input: UpdateCollectionInput) {
  const result = await db
    .updateTable('app.collections')
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
    })
    .where('id', '=', input.collectionId)
    .where('ownerUserid', '=', ownerUserId)
    .executeTakeFirst();

  if (Number(result.numUpdatedRows) === 0) throw new NotFoundError('Collection');

  const collection = await loadCollectionSummary(input.collectionId);
  if (!collection) throw new Error('Failed to load updated collection');
  return { collection };
}

export async function deleteCollection(ownerUserId: string, input: DeleteCollectionInput) {
  const result = await db
    .deleteFrom('app.collections')
    .where('id', '=', input.collectionId)
    .where('ownerUserid', '=', ownerUserId)
    .executeTakeFirst();

  return { deleted: result.numDeletedRows > 0n };
}

export async function leaveCollection(userId: string, input: LeaveCollectionInput) {
  const role = await getAccessRole(userId, input.collectionId);
  if (role === 'owner') {
    throw new ValidationError('Owners cannot leave their own collection — delete it instead');
  }
  if (!role) throw new NotFoundError('Collection');

  const result = await db
    .deleteFrom('app.collectionMembers')
    .where('collectionId', '=', input.collectionId)
    .where('userId', '=', userId)
    .executeTakeFirst();

  return { left: result.numDeletedRows > 0n };
}

export async function addCollectionItem(ownerUserId: string, input: AddCollectionItemInput) {
  const entityTable = ENTITY_TABLE_MAP[input.entityType];
  if (!entityTable) {
    throw new Error(`Unknown entity type: ${input.entityType}`);
  }

  const role = await getAccessRole(ownerUserId, input.collectionId);
  if (!hasAtLeast(role, 'editor')) throw new NotFoundError('Collection');

  await db
    .insertInto('app.collectionItems')
    .values({
      ownerUserid: ownerUserId,
      collectionId: input.collectionId,
      entityTable,
      entityId: input.entityId,
      note: input.note ?? null,
    })
    .onConflict((oc) =>
      oc
        .columns(['collectionId', 'entityTable', 'entityId'])
        .doUpdateSet({ note: input.note ?? null }),
    )
    .execute();

  const item = await db
    .selectFrom('app.collectionItems')
    .selectAll()
    .where('collectionId', '=', input.collectionId)
    .where(sql`entity_table::text`, '=', entityTable)
    .where('entityId', '=', input.entityId)
    .executeTakeFirstOrThrow();

  const mapped: CollectionItem = {
    id: item.id,
    entityType: input.entityType,
    entityId: item.entityId,
    entityName: await getEntityDisplayName(ownerUserId, input.entityType, item.entityId),
    note: item.note,
    sortOrder: item.sortOrder,
    addedAt: toIso(item.createdat)!,
  };

  return { item: mapped };
}

export async function removeCollectionItem(ownerUserId: string, input: RemoveCollectionItemInput) {
  const entityTable = ENTITY_TABLE_MAP[input.entityType];
  if (!entityTable) {
    throw new Error(`Unknown entity type: ${input.entityType}`);
  }

  const role = await getAccessRole(ownerUserId, input.collectionId);
  if (!hasAtLeast(role, 'editor')) throw new NotFoundError('Collection');

  const result = await db
    .deleteFrom('app.collectionItems')
    .where('collectionId', '=', input.collectionId)
    .where(sql`entity_table::text`, '=', entityTable)
    .where('entityId', '=', input.entityId)
    .executeTakeFirst();

  return { removed: result.numDeletedRows > 0n };
}

function mapMemberRow(row: {
  id: string;
  userId: string | null;
  userEmail: string | null;
  invitedEmail: string | null;
  role: string;
  invitedAt: string | Date;
  acceptedAt: string | Date | null;
}): CollectionMember {
  return {
    id: row.id,
    userId: row.userId,
    userEmail: row.userEmail,
    invitedEmail: row.invitedEmail,
    role: toMemberRole(row.role),
    invitedAt: toIso(row.invitedAt)!,
    acceptedAt: toIso(row.acceptedAt),
  };
}

/**
 * Base select for a collection member row, left-joined to `user` so an
 * account-linked member's email comes along for display — invite-by-email
 * members with no account yet naturally get a null userEmail here.
 */
function memberSelectQuery() {
  return db
    .selectFrom('app.collectionMembers as m')
    .leftJoin('user as u', 'u.id', 'm.userId')
    .select([
      'm.id as id',
      'm.userId as userId',
      'u.email as userEmail',
      'm.invitedEmail as invitedEmail',
      'm.role as role',
      'm.invitedAt as invitedAt',
      'm.acceptedAt as acceptedAt',
    ]);
}

export async function inviteMember(ownerUserId: string, input: InviteMemberInput) {
  const caller = await db
    .selectFrom('user')
    .select('email')
    .where('id', '=', ownerUserId)
    .executeTakeFirstOrThrow();

  if (caller.email.toLowerCase() === input.email) {
    throw new ValidationError('Cannot invite yourself to a collection');
  }

  const role = await getAccessRole(ownerUserId, input.collectionId);
  if (!hasAtLeast(role, 'owner')) throw new NotFoundError('Collection');

  const invitee = await db
    .selectFrom('user')
    .select('id')
    .where('email', '=', input.email)
    .executeTakeFirst();

  if (invitee) {
    await db
      .insertInto('app.collectionMembers')
      .values({
        ownerUserid: ownerUserId,
        collectionId: input.collectionId,
        userId: invitee.id,
        role: input.role,
      })
      .onConflict((oc) => oc.columns(['collectionId', 'userId']).doUpdateSet({ role: input.role }))
      .execute();

    const row = await memberSelectQuery()
      .where('m.collectionId', '=', input.collectionId)
      .where('m.userId', '=', invitee.id)
      .executeTakeFirstOrThrow();

    return { member: mapMemberRow(row) };
  }

  // no hominem account for this email yet, so stash the invite by email — it gets
  // activated (userId backfilled) once that email signs up, via activatePendingInvitesForUser
  await db
    .insertInto('app.collectionMembers')
    .values({
      ownerUserid: ownerUserId,
      collectionId: input.collectionId,
      invitedEmail: input.email,
      role: input.role,
    })
    .onConflict((oc) =>
      oc
        .columns(['collectionId', 'invitedEmail'])
        .where('invitedEmail', 'is not', null)
        .doUpdateSet({ role: input.role }),
    )
    .execute();

  const row = await memberSelectQuery()
    .where('m.collectionId', '=', input.collectionId)
    .where('m.invitedEmail', '=', input.email)
    .executeTakeFirstOrThrow();

  return { member: mapMemberRow(row) };
}

export async function updateMemberRole(ownerUserId: string, input: UpdateMemberRoleInput) {
  const role = await getAccessRole(ownerUserId, input.collectionId);
  if (!hasAtLeast(role, 'owner')) throw new NotFoundError('Collection');

  const result = await db
    .updateTable('app.collectionMembers')
    .set({ role: input.role })
    .where('id', '=', input.memberId)
    .where('collectionId', '=', input.collectionId)
    .where('role', '!=', 'owner')
    .executeTakeFirst();

  if (Number(result.numUpdatedRows) === 0) {
    throw new NotFoundError('Collection member', { memberId: input.memberId });
  }

  const row = await memberSelectQuery()
    .where('m.id', '=', input.memberId)
    .executeTakeFirstOrThrow();

  return { member: mapMemberRow(row) };
}

export async function removeMember(ownerUserId: string, input: RemoveMemberInput) {
  const role = await getAccessRole(ownerUserId, input.collectionId);
  if (!hasAtLeast(role, 'owner')) throw new NotFoundError('Collection');

  const result = await db
    .deleteFrom('app.collectionMembers')
    .where('id', '=', input.memberId)
    .where('collectionId', '=', input.collectionId)
    .where('role', '!=', 'owner')
    .executeTakeFirst();

  return { removed: result.numDeletedRows > 0n };
}

/**
 * Turns pending email-only invites into real userId memberships for a newly created
 * account. The invitee still needs to call accept_member_invite — this just makes
 * the invite visible/acceptable now that they exist as a user.
 */
export async function activatePendingInvitesForUser(userId: string, email: string): Promise<void> {
  await db
    .updateTable('app.collectionMembers')
    .set({ userId })
    .where('userId', 'is', null)
    .where(sql<boolean>`lower(invited_email) = lower(${email})`)
    .execute();
}

export async function acceptMemberInvite(ownerUserId: string, input: AcceptMemberInviteInput) {
  const existing = await db
    .selectFrom('app.collectionMembers')
    .selectAll()
    .where('collectionId', '=', input.collectionId)
    .where('userId', '=', ownerUserId)
    .where('acceptedAt', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new NotFoundError('Pending collection invite', { collectionId: input.collectionId });
  }

  const now = new Date();
  await db
    .updateTable('app.collectionMembers')
    .set({ acceptedAt: now })
    .where('collectionId', '=', input.collectionId)
    .where('userId', '=', ownerUserId)
    .execute();

  const row = await memberSelectQuery()
    .where('m.collectionId', '=', input.collectionId)
    .where('m.userId', '=', ownerUserId)
    .executeTakeFirstOrThrow();

  return { member: mapMemberRow(row) };
}

export async function declineMemberInvite(ownerUserId: string, input: AcceptMemberInviteInput) {
  const result = await db
    .deleteFrom('app.collectionMembers')
    .where('collectionId', '=', input.collectionId)
    .where('userId', '=', ownerUserId)
    .where('acceptedAt', 'is', null)
    .executeTakeFirst();

  if (Number(result.numDeletedRows) === 0) {
    throw new NotFoundError('Pending collection invite', { collectionId: input.collectionId });
  }

  return { removed: true };
}

export async function listCollections(ownerUserId: string, input: ListCollectionsInput) {
  const cursor = input.cursor
    ? decodePageCursor(input.cursor, {
        route: 'collections',
        filter: '',
        keys: ['timestamp', 'uuid'],
      })
    : null;

  let query = collectionSummaryQuery().where((eb) =>
    eb.or([
      eb('c.ownerUserid', '=', ownerUserId),
      eb.exists(
        eb
          .selectFrom('app.collectionMembers')
          .select('app.collectionMembers.id')
          .whereRef('app.collectionMembers.collectionId', '=', 'c.id')
          .where('app.collectionMembers.userId', '=', ownerUserId)
          .where('app.collectionMembers.acceptedAt', 'is not', null),
      ),
    ]),
  );

  if (cursor) {
    const [createdAt, id] = cursor;
    query = query.where(
      sql<boolean>`("c"."createdat", "c"."id") < (${createdAt}::timestamptz, ${id}::uuid)`,
    );
  }

  // Most recently created first, with `id` as the tiebreaker that gives the keyset walk a total
  // order. The cursor carries the raw PostgreSQL timestamp so same-millisecond rows still page.
  const rows = await query
    .orderBy('createdat', 'desc')
    .orderBy('id', 'desc')
    .limit(input.limit + 1)
    .execute();
  const page = toPage(rows, input.limit, (last) =>
    encodePageCursor('collections', '', [last.createdat, last.id]),
  );

  const collections = page.items.map(toCollectionSummary);

  return { collections, count: collections.length, nextCursor: page.next };
}

export async function listPendingInvites(ownerUserId: string, input: ListPendingInvitesInput) {
  const rows = await db
    .selectFrom('app.collectionMembers')
    .select(['collectionId', 'role', 'invitedAt'])
    .where('userId', '=', ownerUserId)
    .where('acceptedAt', 'is', null)
    .orderBy('invitedAt', 'desc')
    .execute();

  const summaries = rows.length
    ? await collectionSummaryQuery()
        .where(
          'c.id',
          'in',
          rows.map((row) => row.collectionId),
        )
        .execute()
    : [];
  const byId = new Map(summaries.map((summary) => [summary.id, toCollectionSummary(summary)]));
  const invites = rows.flatMap((row) => {
    const collection = byId.get(row.collectionId);
    return collection
      ? [{ collection, role: toMemberRole(row.role), invitedAt: toIso(row.invitedAt)! }]
      : [];
  });

  const limited = invites.slice(0, input.limit);
  return { invites: limited, count: limited.length };
}

export async function getPendingInvite(ownerUserId: string, collectionId: string) {
  const row = await db
    .selectFrom('app.collectionMembers')
    .select(['collectionId', 'role', 'invitedAt'])
    .where('collectionId', '=', collectionId)
    .where('userId', '=', ownerUserId)
    .where('acceptedAt', 'is', null)
    .executeTakeFirst();
  if (!row) return null;
  const collection = await loadCollectionSummary(row.collectionId);
  return collection
    ? { collection, role: toMemberRole(row.role), invitedAt: toIso(row.invitedAt)! }
    : null;
}

export async function collectionDetail(
  ownerUserId: string,
  collectionId: string,
): Promise<CollectionDetail> {
  const role = await getAccessRole(ownerUserId, collectionId);
  if (!role) return { collection: null, items: [], members: [], viewerRole: null };

  const collection = await loadCollectionSummary(collectionId);

  const itemRows = await db
    .selectFrom('app.collectionItems')
    .selectAll()
    .where('collectionId', '=', collectionId)
    .orderBy('createdat', 'desc')
    .execute();

  const memberRows = await memberSelectQuery().where('m.collectionId', '=', collectionId).execute();

  const items: CollectionItem[] = await Promise.all(
    itemRows.map(async (row): Promise<CollectionItem> => {
      const entityType = entityTypeForTable(row.entityTable);
      if (!entityType) {
        throw new Error(`Unknown collection item entity table: ${row.entityTable}`);
      }

      return {
        id: row.id,
        entityType,
        entityId: row.entityId,
        entityName: await getEntityDisplayName(ownerUserId, entityType, row.entityId),
        note: row.note,
        sortOrder: row.sortOrder,
        addedAt: toIso(row.createdat)!,
      };
    }),
  );

  const members: CollectionMember[] = memberRows.map(mapMemberRow);

  return { collection, items, members, viewerRole: role };
}

/**
 * Every collection-item link the caller can see, in one call. Still's library
 * sync uses this instead of one `collectionDetail` per collection (N+1).
 * Unbounded: accessible collections are capped by sharing, not by the
 * `listCollections` page size, so sync never misses membership.
 */
export async function collectionMembership(ownerUserId: string) {
  const ownedRows = await db
    .selectFrom('app.collections')
    .select('id')
    .where('ownerUserid', '=', ownerUserId)
    .execute();

  const memberRows = await db
    .selectFrom('app.collectionMembers')
    .select('collectionId as id')
    .where('userId', '=', ownerUserId)
    .where('acceptedAt', 'is not', null)
    .execute();

  const ids = [...new Set([...ownedRows, ...memberRows].map((row) => row.id))];
  if (ids.length === 0) return { membership: [], count: 0 };

  const itemRows = await db
    .selectFrom('app.collectionItems')
    .select(['collectionId', 'entityTable', 'entityId'])
    .where('collectionId', 'in', ids)
    .execute();

  const membership = itemRows.flatMap((row) => {
    const entityType = entityTypeForTable(row.entityTable);
    if (!entityType) return [];
    return [{ collectionId: row.collectionId, entityType, entityId: row.entityId }];
  });

  return { membership, count: membership.length };
}
