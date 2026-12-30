import { randomBytes } from 'node:crypto';

import { db, sql } from '@hominem/db/core';
import { ConflictError, ForbiddenError, NotFoundError } from '@hominem/db/errors';

type UserRow = { id: string; email: string; name: string; image: string | null };
type ListUserOutput = { id: string; email: string | null; name: string; image: string | null };

type ListRow = {
  id: string;
  ownerUserid: string;
  name: string;
  description: string | null;
  isPublic: boolean;
  createdat: Date | string;
  updatedat: Date | string;
};

type InviteRow = {
  id: string;
  listId: string;
  invitingUserid: string;
  invitedUserid: string | null;
  invitedEmail: string;
  token: string;
  status: string;
  createdat: Date | string;
  updatedat: Date | string;
};

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNumber(value: string | number | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is string => typeof item === 'string');
}

function toListUser(user: UserRow | undefined | null): ListUserOutput | null {
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, image: user.image };
}

async function loadUser(userId: string): Promise<UserRow | undefined> {
  return db
    .selectFrom('user')
    .select(['id', 'email', 'name', 'image'])
    .where('id', '=', userId)
    .executeTakeFirst();
}

async function getListRow(listId: string): Promise<ListRow | undefined> {
  const row = await db
    .selectFrom('app.placeLists')
    .selectAll()
    .where('id', '=', listId)
    .executeTakeFirst();
  return row;
}

async function isCollaborator(userId: string, listId: string): Promise<boolean> {
  const row = await db
    .selectFrom('app.placeListCollaborators')
    .select('id')
    .where('listId', '=', listId)
    .where('userId', '=', userId)
    .executeTakeFirst();
  return Boolean(row);
}

async function canViewList(userId: string, list: ListRow): Promise<boolean> {
  if (list.ownerUserid === userId || list.isPublic) return true;
  return isCollaborator(userId, list.id);
}

async function loadListOutput(viewer: string, list: ListRow) {
  const [owner, collaboratorRows, itemRows] = await Promise.all([
    loadUser(list.ownerUserid),
    db
      .selectFrom('app.placeListCollaborators as collaborator')
      .innerJoin('user', 'user.id', 'collaborator.userId')
      .select(['user.id', 'user.email', 'user.name', 'user.image'])
      .where('collaborator.listId', '=', list.id)
      .orderBy('collaborator.createdat', 'asc')
      .limit(100)
      .execute(),
    db
      .selectFrom('app.placeListItems as item')
      .innerJoin('app.places as place', 'place.id', 'item.placeId')
      .innerJoin('user', 'user.id', 'item.addedByUserid')
      .select([
        'item.id as itemId',
        'item.description as itemDescription',
        'item.createdat as itemCreatedAt',
        'place.id as placeId',
        'place.googleMapsId as placeGoogleMapsId',
        'place.name as placeName',
        'place.imageUrl as placeImageUrl',
        'place.photos as placePhotos',
        'place.types as placeTypes',
        'place.latitude as placeLatitude',
        'place.longitude as placeLongitude',
        'place.rating as placeRating',
        'place.formattedAddress as placeAddress',
        'user.id as userId',
        'user.email as userEmail',
        'user.name as userName',
        'user.image as userImage',
      ])
      .where('item.listId', '=', list.id)
      .orderBy('item.createdat', 'asc')
      .limit(200)
      .execute(),
  ]);

  const collaborators = collaboratorRows
    .map((row) => toListUser(row))
    .filter((user): user is NonNullable<typeof user> => user !== null);
  const isOwner = list.ownerUserid === viewer;
  // Anyone can read a public list, but only its owner and collaborators see people's emails.
  const isMember = isOwner || collaborators.some((user) => user.id === viewer);
  const visible = <T extends { email: string | null }>(user: T): T =>
    isMember ? user : { ...user, email: null };
  const createdBy = toListUser(owner);

  return {
    id: list.id,
    name: list.name,
    description: list.description,
    ownerId: list.ownerUserid,
    isPublic: list.isPublic,
    createdAt: toIso(list.createdat),
    updatedAt: toIso(list.updatedat),
    createdBy: createdBy ? visible(createdBy) : null,
    isOwnList: isOwner,
    hasAccess: isMember || list.isPublic,
    places: itemRows.map((row) => ({
      id: row.itemId,
      placeId: row.placeId,
      description: row.itemDescription,
      itemAddedAt: toIso(row.itemCreatedAt),
      googleMapsId: row.placeGoogleMapsId,
      name: row.placeName,
      imageUrl: row.placeImageUrl,
      photos: toStringArray(row.placePhotos),
      types: toStringArray(row.placeTypes),
      type: 'PLACE' as const,
      latitude: toNumber(row.placeLatitude),
      longitude: toNumber(row.placeLongitude),
      rating: toNumber(row.placeRating),
      address: row.placeAddress,
      addedBy: visible({
        id: row.userId,
        email: row.userEmail,
        name: row.userName,
        image: row.userImage,
      }),
    })),
    users: collaborators.map(visible),
  };
}

export async function listLists(viewer: string, opts: { limit?: number | undefined } = {}) {
  const owned = await db
    .selectFrom('app.placeLists')
    .select('id')
    .where('ownerUserid', '=', viewer)
    .execute();
  const shared = await db
    .selectFrom('app.placeListCollaborators')
    .select('listId')
    .where('userId', '=', viewer)
    .execute();
  const ids = [...new Set([...owned.map((row) => row.id), ...shared.map((row) => row.listId)])];
  if (ids.length === 0) return [];

  const rows: ListRow[] = await db
    .selectFrom('app.placeLists')
    .selectAll()
    .where('id', 'in', ids)
    .orderBy('updatedat', 'desc')
    .limit(opts.limit ?? 100)
    .execute();
  return Promise.all(rows.map((row) => loadListOutput(viewer, row)));
}

export async function getListById(viewer: string, listId: string) {
  const list = await getListRow(listId);
  if (!list) return null;
  if (!(await canViewList(viewer, list))) return null;
  return loadListOutput(viewer, list);
}

export async function getListByName(viewer: string, name: string) {
  const owned = await db
    .selectFrom('app.placeLists')
    .select('id')
    .where('ownerUserid', '=', viewer)
    .execute();
  const shared = await db
    .selectFrom('app.placeListCollaborators')
    .select('listId')
    .where('userId', '=', viewer)
    .execute();
  const ids = [...new Set([...owned.map((row) => row.id), ...shared.map((row) => row.listId)])];
  if (ids.length === 0) return null;

  const row = await db
    .selectFrom('app.placeLists')
    .selectAll()
    .where('id', 'in', ids)
    .where(sql`lower(name)`, '=', name.trim().toLowerCase())
    .orderBy('updatedat', 'desc')
    .limit(1)
    .executeTakeFirst();
  return row ? loadListOutput(viewer, row) : null;
}

export async function getPublicListById(listId: string) {
  const list = await getListRow(listId);
  if (!list || !list.isPublic) return null;
  // No viewer, so no emails.
  return loadListOutput('', list);
}

export async function createList(
  owner: string,
  input: { name: string; description?: string | undefined; isPublic?: boolean | undefined },
) {
  const inserted = await db
    .insertInto('app.placeLists')
    .values({
      ownerUserid: owner,
      name: input.name,
      description: input.description ?? null,
      isPublic: input.isPublic ?? false,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const list = await getListRow(inserted.id);
  if (!list) throw new NotFoundError('List');
  return loadListOutput(owner, list);
}

type ListUpdateInput = {
  name?: string | undefined;
  description?: string | null | undefined;
  isPublic?: boolean | undefined;
};

async function updateListRow(viewer: string, listId: string, input: ListUpdateInput) {
  const list = await getListRow(listId);
  if (!list || list.ownerUserid !== viewer) return null;
  const values = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
  };
  if (Object.keys(values).length > 0) {
    await db
      .updateTable('app.placeLists')
      .set(values)
      .where('id', '=', listId)
      .where('ownerUserid', '=', viewer)
      .execute();
  }
  return getListRow(listId);
}

export async function updateList(viewer: string, listId: string, input: ListUpdateInput) {
  const row = await updateListRow(viewer, listId, input);
  return row ? loadListOutput(viewer, row) : null;
}

/** Cheap post-update receipt for mutations that don't need the full list payload. */
export async function updateListSummary(viewer: string, listId: string, input: ListUpdateInput) {
  const row = await updateListRow(viewer, listId, input);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isPublic: row.isPublic,
    updatedAt: toIso(row.updatedat),
  };
}

export async function deleteList(viewer: string, listId: string): Promise<boolean> {
  const deleted = await db
    .deleteFrom('app.placeLists')
    .where('id', '=', listId)
    .where('ownerUserid', '=', viewer)
    .returning('id')
    .executeTakeFirst();
  return Boolean(deleted);
}

export async function listsContainingPlace(
  viewer: string,
  input: {
    placeId?: string | undefined;
    googleMapsId?: string | undefined;
    limit?: number | undefined;
  },
) {
  let placeId = input.placeId;
  if (!placeId && input.googleMapsId) {
    const place = await db
      .selectFrom('app.places')
      .select(['id', 'imageUrl'])
      .where('ownerUserid', '=', viewer)
      .where('googleMapsId', '=', input.googleMapsId)
      .executeTakeFirst();
    placeId = place?.id;
  }
  if (!placeId) return [];

  const place = await db
    .selectFrom('app.places')
    .select('imageUrl')
    .where('id', '=', placeId)
    .where('ownerUserid', '=', viewer)
    .executeTakeFirst();
  if (!place) return [];

  const sharedListIds = (
    await db
      .selectFrom('app.placeListCollaborators')
      .select('listId')
      .where('userId', '=', viewer)
      .execute()
  ).map((row) => row.listId);

  const rows = await db
    .selectFrom('app.placeLists as list')
    .innerJoin('app.placeListItems as item', 'item.listId', 'list.id')
    .select(['list.id', 'list.name', 'list.ownerUserid'])
    .where('item.placeId', '=', placeId)
    .where((eb) =>
      eb.or([
        eb('list.ownerUserid', '=', viewer),
        ...(sharedListIds.length > 0 ? [eb('list.id', 'in', sharedListIds)] : []),
      ]),
    )
    .orderBy('list.name', 'asc')
    .limit(input.limit ?? 100)
    .execute();

  const result = [];
  for (const row of rows) {
    const count = await db
      .selectFrom('app.placeListItems')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('listId', '=', row.id)
      .executeTakeFirstOrThrow();
    result.push({
      id: row.id,
      name: row.name,
      isOwner: row.ownerUserid === viewer,
      itemCount: Number(count.count),
      imageUrl: place.imageUrl,
    });
  }
  return result;
}

export async function removeCollaborator(
  owner: string,
  listId: string,
  userId: string,
): Promise<boolean> {
  const list = await getListRow(listId);
  if (!list || list.ownerUserid !== owner) return false;
  const deleted = await db
    .deleteFrom('app.placeListCollaborators')
    .where('listId', '=', listId)
    .where('userId', '=', userId)
    .returning('id')
    .executeTakeFirst();
  return Boolean(deleted);
}

// ── Invites ─────────────────────────────────────────────────────────

async function formatInvite(invite: InviteRow, viewerId?: string) {
  const [list, invitingUser] = await Promise.all([
    db
      .selectFrom('app.placeLists')
      .select(['id', 'name', 'ownerUserid'])
      .where('id', '=', invite.listId)
      .executeTakeFirst(),
    loadUser(invite.invitingUserid),
  ]);
  return {
    id: invite.id,
    listId: invite.listId,
    invitingUserId: invite.invitingUserid,
    invitedUserId: invite.invitedUserid,
    invitedUserEmail: invite.invitedEmail,
    token: invite.token,
    status: invite.status,
    createdAt: toIso(invite.createdat),
    updatedAt: toIso(invite.updatedat),
    ...(list ? { list: { id: list.id, name: list.name, ownerId: list.ownerUserid } } : {}),
    ...(invitingUser
      ? {
          invitingUser: {
            id: invitingUser.id,
            email: invitingUser.email,
            name: invitingUser.name,
          },
        }
      : {}),
    ...(viewerId && invite.invitedUserid && invite.invitedUserid !== viewerId
      ? { belongsToAnotherUser: true }
      : {}),
  };
}

export async function createInvite(
  inviter: string,
  listId: string,
  invitedUserEmail: string,
): Promise<Awaited<ReturnType<typeof formatInvite>> | null> {
  const list = await getListRow(listId);
  if (!list) return null;
  if (list.ownerUserid !== inviter)
    throw new ForbiddenError('Only the list owner can invite people');

  const inviterUser = await loadUser(inviter);
  if (inviterUser && inviterUser.email.toLowerCase() === invitedUserEmail) {
    throw new ConflictError('You cannot invite yourself');
  }

  const invitedUser = await db
    .selectFrom('user')
    .select(['id'])
    .where((eb) => eb.fn('lower', [eb.ref('email')]), '=', invitedUserEmail)
    .executeTakeFirst();

  const token = randomBytes(24).toString('hex');
  const existing = await db
    .selectFrom('app.placeListInvites')
    .select('id')
    .where('listId', '=', listId)
    .where((eb) => eb.fn('lower', [eb.ref('invitedEmail')]), '=', invitedUserEmail)
    .executeTakeFirst();

  const row = existing
    ? await db
        .updateTable('app.placeListInvites')
        .set({
          token,
          status: 'pending',
          invitingUserid: inviter,
          invitedUserid: invitedUser?.id ?? null,
          updatedat: new Date(),
        })
        .where('id', '=', existing.id)
        .returningAll()
        .executeTakeFirstOrThrow()
    : await db
        .insertInto('app.placeListInvites')
        .values({
          listId,
          invitingUserid: inviter,
          invitedUserid: invitedUser?.id ?? null,
          invitedEmail: invitedUserEmail,
          token,
        })
        .returningAll()
        .executeTakeFirstOrThrow();

  return formatInvite(row);
}

export async function getSentInvites(inviter: string, opts: { limit?: number | undefined } = {}) {
  const rows = await db
    .selectFrom('app.placeListInvites')
    .selectAll()
    .where('invitingUserid', '=', inviter)
    .orderBy('createdat', 'desc')
    .limit(opts.limit ?? 100)
    .execute();
  return Promise.all(rows.map((row) => formatInvite(row)));
}

export async function getInvitesByList(
  inviter: string,
  listId: string,
  opts: { limit?: number | undefined } = {},
) {
  const list = await getListRow(listId);
  if (!list || list.ownerUserid !== inviter) return null;
  const rows = await db
    .selectFrom('app.placeListInvites')
    .selectAll()
    .where('listId', '=', listId)
    .orderBy('createdat', 'desc')
    .limit(opts.limit ?? 100)
    .execute();
  return Promise.all(rows.map((row) => formatInvite(row)));
}

export async function getReceivedInvites(
  userId: string,
  userEmail: string,
  opts: { token?: string | undefined; limit?: number | undefined } = {},
) {
  const normalizedEmail = userEmail.toLowerCase();
  let query = db
    .selectFrom('app.placeListInvites')
    .selectAll()
    .where('status', '=', 'pending')
    .where((eb) =>
      eb.or([
        eb('invitedUserid', '=', userId),
        eb(eb.fn('lower', [eb.ref('invitedEmail')]), '=', normalizedEmail),
      ]),
    );
  if (opts.token) {
    query = query.where('token', '=', opts.token);
  }
  const rows = await query
    .orderBy('createdat', 'desc')
    .limit(opts.limit ?? 100)
    .execute();
  return Promise.all(rows.map((row) => formatInvite(row, userId)));
}

async function findInvite(listId: string, token: string): Promise<InviteRow | null> {
  const row = await db
    .selectFrom('app.placeListInvites')
    .selectAll()
    .where('listId', '=', listId)
    .where('token', '=', token)
    .executeTakeFirst();
  return row ?? null;
}

function inviteBelongsToUser(invite: InviteRow, userId: string, userEmail: string): boolean {
  if (invite.invitedUserid === userId) return true;
  return invite.invitedEmail.toLowerCase() === userEmail.toLowerCase();
}

export async function acceptInvite(
  userId: string,
  userEmail: string,
  input: { listId: string; token: string },
) {
  const invite = await findInvite(input.listId, input.token);
  if (!invite) return null;
  if (invite.status !== 'pending') throw new ConflictError('Invite is no longer pending');
  if (!inviteBelongsToUser(invite, userId, userEmail)) {
    throw new ForbiddenError('This invite belongs to someone else');
  }

  await db
    .insertInto('app.placeListCollaborators')
    .values({ listId: invite.listId, userId })
    .onConflict((oc) => oc.columns(['listId', 'userId']).doNothing())
    .execute();
  const updated = await db
    .updateTable('app.placeListInvites')
    .set({ status: 'accepted', invitedUserid: userId, updatedat: new Date() })
    .where('id', '=', invite.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  return formatInvite(updated, userId);
}

export async function declineInvite(
  userId: string,
  userEmail: string,
  input: { listId: string; token: string },
): Promise<boolean> {
  const invite = await findInvite(input.listId, input.token);
  if (!invite) return false;
  if (invite.status !== 'pending') throw new ConflictError('Invite is no longer pending');
  if (!inviteBelongsToUser(invite, userId, userEmail)) {
    throw new ForbiddenError('This invite belongs to someone else');
  }
  await db
    .updateTable('app.placeListInvites')
    .set({ status: 'declined', invitedUserid: userId, updatedat: new Date() })
    .where('id', '=', invite.id)
    .execute();
  return true;
}

export async function getReceivedInvitesForOwner(
  userId: string,
  opts: { token?: string | undefined; limit?: number | undefined } = {},
) {
  const user = await db
    .selectFrom('user')
    .select('email')
    .where('id', '=', userId)
    .executeTakeFirst();
  if (!user) return [];
  return getReceivedInvites(userId, user.email, opts);
}

export async function acceptInviteForOwner(
  userId: string,
  input: { listId: string; token: string },
) {
  const user = await db
    .selectFrom('user')
    .select('email')
    .where('id', '=', userId)
    .executeTakeFirst();
  if (!user) return null;
  return acceptInvite(userId, user.email, input);
}

export async function declineInviteForOwner(
  userId: string,
  input: { listId: string; token: string },
): Promise<boolean> {
  const user = await db
    .selectFrom('user')
    .select('email')
    .where('id', '=', userId)
    .executeTakeFirst();
  if (!user) return false;
  return declineInvite(userId, user.email, input);
}

export async function deleteInvite(
  inviter: string,
  listId: string,
  inviteId: string,
): Promise<boolean> {
  const list = await getListRow(listId);
  if (!list || list.ownerUserid !== inviter) return false;
  const deleted = await db
    .deleteFrom('app.placeListInvites')
    .where('id', '=', inviteId)
    .where('listId', '=', listId)
    .returning('id')
    .executeTakeFirst();
  return Boolean(deleted);
}

export async function previewInvite(token: string) {
  const invite = await db
    .selectFrom('app.placeListInvites')
    .select(['listId', 'invitedEmail'])
    .where('token', '=', token)
    .executeTakeFirst();
  if (!invite) return null;
  const list = await db
    .selectFrom('app.placeLists')
    .select(['name'])
    .where('id', '=', invite.listId)
    .executeTakeFirst();
  if (!list) return null;
  const firstItem = await db
    .selectFrom('app.placeListItems as item')
    .innerJoin('app.places as place', 'place.id', 'item.placeId')
    .select(['place.name', 'place.imageUrl'])
    .where('item.listId', '=', invite.listId)
    .orderBy('item.createdat', 'asc')
    .limit(1)
    .executeTakeFirst();
  return {
    listId: invite.listId,
    listName: list.name,
    coverPhoto: firstItem?.imageUrl ?? null,
    firstItemName: firstItem?.name ?? null,
    invitedUserEmail: invite.invitedEmail,
  };
}
