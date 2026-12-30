import { db, sql } from '@hominem/db/core';
import { NotFoundError, ValidationError } from '@hominem/db/errors';

type PlaceRow = {
  id: string;
  ownerUserid: string;
  name: string;
  description: string | null;
  formattedAddress: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  imageUrl: string | null;
  googleMapsId: string | null;
  rating: string | number | null;
  priceLevel: number | null;
  photos: unknown;
  types: unknown;
  websiteUri: string | null;
  phoneNumber: string | null;
  businessStatus: string | null;
  openingHours: string | null;
  createdat: Date | string;
  updatedat: Date | string;
};

type VisitRow = {
  id: string;
  ownerUserid: string;
  placeId: string | null;
  title: string | null;
  description: string | null;
  visitedAt: Date | string | null;
  notes: string | null;
  visitRating: number | null;
  visitReview: string | null;
  tags: string[];
  people: string[];
  createdat: Date | string;
  updatedat: Date | string;
};

type VisitPlaceRow = {
  placeName: string | null;
  placeAddress: string | null;
  placeLatitude: string | number | null;
  placeLongitude: string | number | null;
  placeImageUrl: string | null;
};

function toIso(value: string | Date | null | undefined): string {
  return value instanceof Date ? value.toISOString() : new Date(value ?? 0).toISOString();
}

function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is string => typeof item === 'string');
}

function toPlace(row: PlaceRow) {
  return {
    id: row.id,
    userId: row.ownerUserid,
    name: row.name,
    description: row.description,
    address: row.formattedAddress,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    imageUrl: row.imageUrl,
    googleMapsId: row.googleMapsId ?? '',
    rating: toNumber(row.rating),
    priceLevel: row.priceLevel,
    photos: toStringArray(row.photos),
    types: toStringArray(row.types),
    websiteUri: row.websiteUri,
    phoneNumber: row.phoneNumber,
    businessStatus: row.businessStatus,
    openingHours: row.openingHours,
    createdAt: toIso(row.createdat),
    updatedAt: toIso(row.updatedat),
  };
}

const placeColumns = [
  'id',
  'ownerUserid',
  'name',
  'description',
  'formattedAddress',
  'latitude',
  'longitude',
  'imageUrl',
  'googleMapsId',
  'rating',
  'priceLevel',
  'photos',
  'types',
  'websiteUri',
  'phoneNumber',
  'businessStatus',
  'openingHours',
  'createdat',
  'updatedat',
] as const;

type PlaceInput = {
  name: string;
  googleMapsId?: string;
  description?: string | null | undefined;
  address?: string | null | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
  imageUrl?: string | null | undefined;
  rating?: number | null | undefined;
  priceLevel?: number | null | undefined;
  photos?: string[] | null | undefined;
  types?: string[] | null | undefined;
  websiteUri?: string | null | undefined;
  phoneNumber?: string | null | undefined;
  businessStatus?: string | null | undefined;
  openingHours?: string | null | undefined;
};

function placeInsertValues(owner: string, input: PlaceInput) {
  return {
    ownerUserid: owner,
    name: input.name,
    googleMapsId: input.googleMapsId ?? null,
    description: input.description ?? null,
    formattedAddress: input.address ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    imageUrl: input.imageUrl ?? null,
    rating: input.rating ?? null,
    priceLevel: input.priceLevel ?? null,
    photos: input.photos ? JSON.stringify(input.photos) : null,
    types: input.types ? JSON.stringify(input.types) : null,
    websiteUri: input.websiteUri ?? null,
    phoneNumber: input.phoneNumber ?? null,
    businessStatus: input.businessStatus ?? null,
    openingHours: input.openingHours ?? null,
  };
}

function placeUpdateValues(input: Partial<PlaceInput>) {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.address !== undefined ? { formattedAddress: input.address } : {}),
    ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
    ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
    ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
    ...(input.rating !== undefined ? { rating: input.rating } : {}),
    ...(input.priceLevel !== undefined ? { priceLevel: input.priceLevel } : {}),
    ...(input.photos !== undefined
      ? { photos: input.photos ? JSON.stringify(input.photos) : null }
      : {}),
    ...(input.types !== undefined
      ? { types: input.types ? JSON.stringify(input.types) : null }
      : {}),
    ...(input.websiteUri !== undefined ? { websiteUri: input.websiteUri } : {}),
    ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
    ...(input.businessStatus !== undefined ? { businessStatus: input.businessStatus } : {}),
    ...(input.openingHours !== undefined ? { openingHours: input.openingHours } : {}),
  };
}

export async function listPlaces(
  owner: string,
  opts: { listId?: string | undefined; limit?: number | undefined } = {},
) {
  const limit = opts.limit ?? 200;
  if (opts.listId) {
    const itemRows = await db
      .selectFrom('app.placeListItems as item')
      .innerJoin('app.places as place', 'place.id', 'item.placeId')
      .selectAll('place')
      .where('item.listId', '=', opts.listId)
      .where('place.ownerUserid', '=', owner)
      .orderBy('item.createdat', 'desc')
      .limit(limit)
      .execute();
    return itemRows.map(toPlace);
  }

  const rows = await db
    .selectFrom('app.places')
    .select(placeColumns)
    .where('ownerUserid', '=', owner)
    .where('googleMapsId', 'is not', null)
    .orderBy('updatedat', 'desc')
    .limit(limit)
    .execute();
  return rows.map(toPlace);
}

async function canViewPlace(viewer: string, row: PlaceRow): Promise<boolean> {
  if (row.ownerUserid === viewer) return true;
  const sharedListIds = (
    await db
      .selectFrom('app.placeListCollaborators')
      .select('listId')
      .where('userId', '=', viewer)
      .execute()
  ).map((item) => item.listId);

  const visibleItem = await db
    .selectFrom('app.placeListItems as item')
    .innerJoin('app.placeLists as list', 'list.id', 'item.listId')
    .select('item.id')
    .where('item.placeId', '=', row.id)
    .where((eb) =>
      eb.or([
        eb('list.ownerUserid', '=', viewer),
        eb('list.isPublic', '=', true),
        ...(sharedListIds.length > 0 ? [eb('list.id', 'in', sharedListIds)] : []),
      ]),
    )
    .limit(1)
    .executeTakeFirst();
  return Boolean(visibleItem);
}

export async function getPlaceById(viewer: string, id: string) {
  const row = await db
    .selectFrom('app.places')
    .select(placeColumns)
    .where('id', '=', id)
    .executeTakeFirst();
  if (!row) return null;
  if (!(await canViewPlace(viewer, row))) return null;
  return toPlace(row);
}

export async function getPlaceByGoogleMapsId(owner: string, googleMapsId: string) {
  const row = await db
    .selectFrom('app.places')
    .select(placeColumns)
    .where('googleMapsId', '=', googleMapsId)
    .where('ownerUserid', '=', owner)
    .executeTakeFirst();
  return row ? toPlace(row) : null;
}

export async function createPlace(
  owner: string,
  input: PlaceInput & { listIds?: string[] | undefined },
) {
  const existing = input.googleMapsId
    ? await db
        .selectFrom('app.places')
        .select('id')
        .where('ownerUserid', '=', owner)
        .where('googleMapsId', '=', input.googleMapsId)
        .executeTakeFirst()
    : undefined;

  let placeId: string;
  if (existing) {
    placeId = existing.id;
    const values = placeUpdateValues(input);
    if (Object.keys(values).length > 0) {
      await db.updateTable('app.places').set(values).where('id', '=', placeId).execute();
    }
  } else {
    const inserted = await db
      .insertInto('app.places')
      .values(placeInsertValues(owner, input))
      .returning('id')
      .executeTakeFirstOrThrow();
    placeId = inserted.id;
  }

  if (input.listIds && input.listIds.length > 0) {
    const added = await addPlaceToLists(owner, placeId, input.listIds);
    if (!added) throw new NotFoundError('List');
  }

  const place = await getPlaceById(owner, placeId);
  if (!place) throw new NotFoundError('Place');
  return place;
}

export async function updatePlace(owner: string, id: string, input: Partial<PlaceInput>) {
  const values = placeUpdateValues(input);
  if (Object.keys(values).length === 0) {
    return getPlaceById(owner, id);
  }
  const updated = await db
    .updateTable('app.places')
    .set(values)
    .where('id', '=', id)
    .where('ownerUserid', '=', owner)
    .returning('id')
    .executeTakeFirst();
  if (!updated) return null;
  return getPlaceById(owner, id);
}

export async function deletePlace(owner: string, id: string): Promise<boolean> {
  const deleted = await db
    .deleteFrom('app.places')
    .where('id', '=', id)
    .where('ownerUserid', '=', owner)
    .returning('id')
    .executeTakeFirst();
  return Boolean(deleted);
}

async function canEditList(owner: string, listId: string): Promise<boolean> {
  const list = await db
    .selectFrom('app.placeLists as list')
    .select('list.ownerUserid')
    .where('list.id', '=', listId)
    .executeTakeFirst();
  if (!list) return false;
  if (list.ownerUserid === owner) return true;
  const collaborator = await db
    .selectFrom('app.placeListCollaborators')
    .select('id')
    .where('listId', '=', listId)
    .where('userId', '=', owner)
    .executeTakeFirst();
  return Boolean(collaborator);
}

export async function addPlaceToLists(
  owner: string,
  placeId: string,
  listIds: string[],
): Promise<{ success: boolean; addedToLists: number } | null> {
  const place = await db
    .selectFrom('app.places')
    .select('id')
    .where('id', '=', placeId)
    .where('ownerUserid', '=', owner)
    .executeTakeFirst();
  if (!place) return null;

  for (const listId of listIds) {
    if (!(await canEditList(owner, listId))) return null;
  }

  let added = 0;
  for (const listId of listIds) {
    const inserted = await db
      .insertInto('app.placeListItems')
      .values({ listId, placeId, addedByUserid: owner })
      .onConflict((oc) => oc.columns(['listId', 'placeId']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted) added += 1;
    await db
      .updateTable('app.placeLists')
      .set({ updatedat: new Date() })
      .where('id', '=', listId)
      .execute();
  }
  return { success: true, addedToLists: added };
}

export async function removePlaceFromList(
  owner: string,
  placeId: string,
  listId: string,
): Promise<boolean> {
  if (!(await canEditList(owner, listId))) return false;
  const deleted = await db
    .deleteFrom('app.placeListItems')
    .where('listId', '=', listId)
    .where('placeId', '=', placeId)
    .returning('id')
    .executeTakeFirst();
  if (deleted) {
    await db
      .updateTable('app.placeLists')
      .set({ updatedat: new Date() })
      .where('id', '=', listId)
      .execute();
  }
  return Boolean(deleted);
}

// ── Visits ──────────────────────────────────────────────────────────

function parseVisitDate(value: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) {
    throw new ValidationError('Invalid visit date', { date: value });
  }
  return parsed;
}

type VisitOutput = {
  id: string;
  placeId: string;
  title: string | null;
  description: string | null;
  date: string;
  visitNotes: string | null;
  visitRating: number | null;
  visitReview: string | null;
  tags: string[];
  people: string[];
  createdAt: string;
  updatedAt: string;
  place?: {
    id: string;
    name: string;
    address: string | null;
    latitude: number | null;
    longitude: number | null;
    imageUrl: string | null;
  };
};

function toVisit(row: VisitRow, place?: VisitPlaceRow): VisitOutput {
  const visit: VisitOutput = {
    id: row.id,
    placeId: row.placeId ?? '',
    title: row.title,
    description: row.description,
    date: toIso(row.visitedAt ?? row.createdat),
    visitNotes: row.notes,
    visitRating: row.visitRating,
    visitReview: row.visitReview,
    tags: row.tags ?? [],
    people: row.people ?? [],
    createdAt: toIso(row.createdat),
    updatedAt: toIso(row.updatedat),
  };
  if (!place?.placeName) return visit;
  return {
    ...visit,
    place: {
      id: row.placeId ?? '',
      name: place.placeName,
      address: place.placeAddress,
      latitude: toNumber(place.placeLatitude),
      longitude: toNumber(place.placeLongitude),
      imageUrl: place.placeImageUrl,
    },
  };
}

const visitColumns = [
  'id',
  'ownerUserid',
  'placeId',
  'title',
  'description',
  'visitedAt',
  'notes',
  'visitRating',
  'visitReview',
  'tags',
  'people',
  'createdat',
  'updatedat',
] as const;

type VisitInput = {
  title?: string | undefined;
  description?: string | null | undefined;
  date?: string | undefined;
  visitNotes?: string | null | undefined;
  visitRating?: number | null | undefined;
  visitReview?: string | null | undefined;
  tags?: string[] | undefined;
  people?: string[] | undefined;
};

export async function logVisit(
  owner: string,
  placeId: string,
  input: VisitInput & { title: string; date: string },
): Promise<VisitOutput | null> {
  const place = await db
    .selectFrom('app.places')
    .select('id')
    .where('id', '=', placeId)
    .where('ownerUserid', '=', owner)
    .executeTakeFirst();
  if (!place) return null;

  const row = await db
    .insertInto('app.placeVisits')
    .values({
      ownerUserid: owner,
      placeId,
      title: input.title,
      description: input.description ?? null,
      visitedAt: parseVisitDate(input.date),
      notes: input.visitNotes ?? null,
      visitRating: input.visitRating ?? null,
      visitReview: input.visitReview ?? null,
      tags: input.tags ?? [],
      people: input.people ?? [],
      source: 'places',
    })
    .returning(visitColumns)
    .executeTakeFirstOrThrow();
  return toVisit(row);
}

export async function updateVisit(owner: string, visitId: string, input: VisitInput) {
  const values = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.date !== undefined ? { visitedAt: parseVisitDate(input.date) } : {}),
    ...(input.visitNotes !== undefined ? { notes: input.visitNotes } : {}),
    ...(input.visitRating !== undefined ? { visitRating: input.visitRating } : {}),
    ...(input.visitReview !== undefined ? { visitReview: input.visitReview } : {}),
    ...(input.tags !== undefined ? { tags: input.tags } : {}),
    ...(input.people !== undefined ? { people: input.people } : {}),
  };
  if (Object.keys(values).length === 0) {
    const existing = await db
      .selectFrom('app.placeVisits')
      .select(visitColumns)
      .where('id', '=', visitId)
      .where('ownerUserid', '=', owner)
      .executeTakeFirst();
    return existing ? toVisit(existing) : null;
  }
  const row = await db
    .updateTable('app.placeVisits')
    .set(values)
    .where('id', '=', visitId)
    .where('ownerUserid', '=', owner)
    .returning(visitColumns)
    .executeTakeFirst();
  return row ? toVisit(row) : null;
}

export async function deleteVisit(owner: string, visitId: string): Promise<boolean> {
  const deleted = await db
    .deleteFrom('app.placeVisits')
    .where('id', '=', visitId)
    .where('ownerUserid', '=', owner)
    .returning('id')
    .executeTakeFirst();
  return Boolean(deleted);
}

export async function getPlaceVisits(
  owner: string,
  placeId: string,
  opts: { limit?: number | undefined } = {},
) {
  const rows = await db
    .selectFrom('app.placeVisits')
    .select(visitColumns)
    .where('ownerUserid', '=', owner)
    .where('placeId', '=', placeId)
    .orderBy('visitedAt', 'desc')
    .limit(opts.limit ?? 100)
    .execute();
  return rows.map((row) => toVisit(row));
}

export async function getVisitById(owner: string, visitId: string) {
  const row = await db
    .selectFrom('app.placeVisits')
    .select(visitColumns)
    .where('id', '=', visitId)
    .where('ownerUserid', '=', owner)
    .executeTakeFirst();
  return row ? toVisit(row) : null;
}

export async function getMyVisits(
  owner: string,
  opts: {
    placeId?: string | undefined;
    placeName?: string | undefined;
    title?: string | undefined;
    limit: number;
  },
) {
  let query = db
    .selectFrom('app.placeVisits as visit')
    .leftJoin('app.places as place', 'place.id', 'visit.placeId')
    .select([
      'visit.id',
      'visit.ownerUserid',
      'visit.placeId',
      'visit.title',
      'visit.description',
      'visit.visitedAt',
      'visit.notes',
      'visit.visitRating',
      'visit.visitReview',
      'visit.tags',
      'visit.people',
      'visit.createdat',
      'visit.updatedat',
      'place.name as placeName',
      'place.formattedAddress as placeAddress',
      'place.latitude as placeLatitude',
      'place.longitude as placeLongitude',
      'place.imageUrl as placeImageUrl',
    ])
    .where('visit.ownerUserid', '=', owner);

  if (opts.placeId) {
    query = query.where('visit.placeId', '=', opts.placeId);
  }
  if (opts.placeName) {
    query = query.where(sql<boolean>`lower(place.name) = lower(${opts.placeName})`);
  }
  if (opts.title) {
    query = query.where(
      sql<boolean>`strpos(lower(coalesce(visit.title, '')), lower(${opts.title})) > 0`,
    );
  }

  const rows = await query.orderBy('visit.visitedAt', 'desc').limit(opts.limit).execute();
  return rows.map((row) => toVisit(row, row));
}

export async function getVisitStats(owner: string, placeId?: string) {
  const rows = await db
    .selectFrom('app.placeVisits')
    .select(['visitedAt', 'visitRating', 'tags', 'people'])
    .where('ownerUserid', '=', owner)
    .$if(placeId !== undefined, (qb) => qb.where('placeId', '=', placeId!))
    .orderBy('visitedAt', 'asc')
    .limit(5000)
    .execute();

  const rated = rows.filter((row) => row.visitRating !== null);
  const averageRating =
    rated.length === 0
      ? null
      : rated.reduce((sum, row) => sum + (row.visitRating ?? 0), 0) / rated.length;

  const tagCounts = new Map<string, number>();
  const peopleCounts = new Map<string, number>();
  for (const row of rows) {
    for (const tag of row.tags ?? []) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    for (const person of row.people ?? []) {
      peopleCounts.set(person, (peopleCounts.get(person) ?? 0) + 1);
    }
  }

  return {
    totalVisits: rows.length,
    averageRating,
    firstVisit: rows[0]?.visitedAt ? toIso(rows[0].visitedAt) : null,
    lastVisit: rows.at(-1)?.visitedAt ? toIso(rows.at(-1)!.visitedAt) : null,
    tags: [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 100)
      .map(([tag, count]) => ({ tag, count })),
    people: [...peopleCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 100)
      .map(([person, count]) => ({ person, count })),
  };
}
