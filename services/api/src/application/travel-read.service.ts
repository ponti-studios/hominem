import { db, sql } from '@hominem/db/core';

import { getTravelAirport } from './airport-catalogue.service';
import { listPlaceResidences } from './place-residences.service';
import { haversineKm } from './travel-analytics-data.service';

type Page = { limit: number; offset: number };

function paginate<T>(items: T[], { limit, offset }: Page) {
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    limit,
    offset,
    truncated: offset + limit < items.length,
  };
}

const norm = (value: unknown) => String(value ?? '').toLocaleLowerCase();
const includes = (value: unknown, query?: string) => !query || norm(value).includes(norm(query));
const inRange = (start: string | null, end: string | null, from?: string, to?: string) =>
  (!from || !end || end >= from) && (!to || !start || start <= to);
export const compareNullableDate = (a: string | null, b: string | null) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : a.localeCompare(b);
const daysBetween = (from: string | null, to: string | null) => {
  if (!from || !to) return null;
  return Math.max(
    0,
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000),
  );
};

async function allTransport(owner: string) {
  const rows = await db
    .selectFrom('app.travelTransport')
    .selectAll()
    .where('ownerUserid', '=', owner)
    .execute();
  const selections = rows.flatMap((leg) => [
    { code: leg.origin, referenceId: leg.originReferenceId },
    { code: leg.destination, referenceId: leg.destinationReferenceId },
  ]);
  const resolved = await Promise.all(
    selections.map(({ code, referenceId }) => getTravelAirport(owner, code, referenceId)),
  );
  const byCode = new Map(
    resolved.flatMap((airport) =>
      airport ? [[`${airport.code}:${airport.referenceId}`, airport] as const] : [],
    ),
  );
  return rows.map((leg) => {
    const origin =
      byCode.get(`${leg.origin.toUpperCase()}:${leg.originReferenceId ?? ''}`) ??
      [...byCode.values()].find((airport) => airport.code === leg.origin.toUpperCase());
    const destination =
      byCode.get(`${leg.destination.toUpperCase()}:${leg.destinationReferenceId ?? ''}`) ??
      [...byCode.values()].find((airport) => airport.code === leg.destination.toUpperCase());
    return {
      ...leg,
      originCode: leg.origin,
      originName: origin?.name ?? null,
      originPlace: origin?.servesPlace ?? null,
      originCity: origin?.city ?? null,
      originCountry: origin?.country ?? null,
      originLatitude: origin?.latitude ?? null,
      originLongitude: origin?.longitude ?? null,
      destinationCode: leg.destination,
      destinationName: destination?.name ?? null,
      destinationPlace: destination?.servesPlace ?? null,
      destinationCity: destination?.city ?? null,
      destinationCountry: destination?.country ?? null,
      destinationLatitude: destination?.latitude ?? null,
      destinationLongitude: destination?.longitude ?? null,
      distanceKm: origin && destination ? haversineKm(origin, destination) : null,
    };
  });
}

async function travelPlaces(owner: string, { wantedOnly = false } = {}) {
  const { rows } = await sql<{
    id: string;
    placeId: string;
    ownerUserid: string;
    place: string;
    country: string | null;
    type: string | null;
    wantToGo: boolean;
    firstVisited: string | null;
    lastVisited: string | null;
    notes: string | null;
    archived: boolean;
    createdAt: string;
    updatedAt: string;
  }>`SELECT p.id, t.place_id, t.owner_userid, p.name AS place,
    p.country, p.place_type AS type, t.want_to_go, p.first_visited, p.last_visited,
    p.notes, t.archived, t.created_at, t.updated_at FROM app.travel_places t
    JOIN app.places p ON p.id=t.place_id AND p.owner_userid=t.owner_userid
    WHERE t.owner_userid=${owner}
    ${wantedOnly ? sql`AND t.want_to_go ORDER BY p.country, p.name` : sql``}`.execute(db);
  return rows;
}

async function decoratedPlaces(owner: string) {
  const [places, segments, residences] = await Promise.all([
    travelPlaces(owner),
    sql<{
      placeId: string;
    }>`SELECT place_id FROM app.travel_journey_segments WHERE owner_userid=${owner}`.execute(db),
    sql<{
      placeId: string;
      ongoing: boolean;
    }>`SELECT r.place_id, rp.ongoing FROM app.place_residences r JOIN app.place_residence_periods rp ON rp.residence_id=r.id AND rp.owner_userid=r.owner_userid WHERE r.owner_userid=${owner}`.execute(
      db,
    ),
  ]);
  const visits = Map.groupBy(segments.rows, (segment) => segment.placeId);
  const homes = Map.groupBy(residences.rows, (residence) => residence.placeId);
  return places.map((place) => {
    const segmentCount = visits.get(place.id)?.length ?? 0;
    const livedIn = homes.has(place.id);
    const status = place.wantToGo
      ? 'Want to go'
      : segmentCount > 0 || livedIn
        ? 'Visited'
        : 'Saved';
    return {
      ...place,
      status,
      relationships: {
        visited: segmentCount > 0,
        segmentCount,
        livedIn,
        currentlyHome: homes.get(place.id)?.some((home) => home.ongoing) ?? false,
        wantToGo: place.wantToGo,
        status,
      },
    };
  });
}

async function placesById(owner: string) {
  const places = await db
    .selectFrom('app.places')
    .select(['id', 'name as place', 'country'])
    .where('ownerUserid', '=', owner)
    .execute();
  return new Map(places.map((place) => [place.id, place]));
}

function segmentsWithPlace(owner: string) {
  return db
    .selectFrom('app.travelJourneySegments as s')
    .innerJoin('app.places as p', 'p.id', 's.placeId')
    .select([
      's.id',
      's.seq',
      's.journeyId',
      's.placeId',
      's.arrivalDate',
      's.departureDate',
      's.notes',
      's.createdAt',
      's.updatedAt',
      'p.name as place',
      'p.country',
    ])
    .where('s.ownerUserid', '=', owner);
}

function travelStays(owner: string) {
  return db.selectFrom('app.travelStays').selectAll().where('ownerUserid', '=', owner);
}

async function journeySummaries(owner: string) {
  const [journeys, segments, placeById] = await Promise.all([
    db.selectFrom('app.travelJourneys').selectAll().where('ownerUserid', '=', owner).execute(),
    db
      .selectFrom('app.travelJourneySegments')
      .selectAll()
      .where('ownerUserid', '=', owner)
      .orderBy('seq')
      .execute(),
    placesById(owner),
  ]);
  return journeys.map((journey) => {
    const tripSegments = segments.filter((segment) => segment.journeyId === journey.id);
    const segmentPlaces = tripSegments
      .map((segment) => placeById.get(segment.placeId))
      .filter((place) => place !== undefined);
    return {
      ...journey,
      segmentCount: tripSegments.length,
      places: segmentPlaces.map(({ place }) => place),
      countries: [...new Set(segmentPlaces.flatMap(({ country }) => (country ? [country] : [])))],
    };
  });
}

export async function listTravelJourneys(
  owner: string,
  input: {
    limit: number;
    offset: number;
    archived: boolean;
    year?: number;
    purpose?: string;
    from?: string;
    to?: string;
    upcoming?: boolean;
    query?: string;
  },
) {
  const today = new Date().toISOString().slice(0, 10);
  const filtered = (await journeySummaries(owner))
    .filter(
      (journey) =>
        (input.archived || !journey.archived) &&
        (input.year === undefined || journey.startDate?.slice(0, 4) === String(input.year)) &&
        (!input.purpose || journey.purpose === input.purpose) &&
        inRange(journey.startDate, journey.endDate, input.from, input.to) &&
        (input.upcoming === undefined ||
          (journey.startDate !== null && journey.startDate >= today === input.upcoming)) &&
        (!input.query ||
          includes(journey.name, input.query) ||
          includes(journey.notes, input.query)),
    )
    .sort(
      (a, b) =>
        (b.startDate ?? '').localeCompare(a.startDate ?? '') || a.name.localeCompare(b.name),
    );
  const { items: journeys, ...page } = paginate(filtered, input);
  return { journeys, ...page };
}

export async function getTravelJourney(owner: string, input: { id: string }) {
  const journey = (await journeySummaries(owner)).find((row) => row.id === input.id);
  if (!journey) return null;
  const [segments, legs, stays] = await Promise.all([
    segmentsWithPlace(owner).where('s.journeyId', '=', journey.id).orderBy('s.seq').execute(),
    allTransport(owner).then((rows) =>
      rows
        .filter((leg) => leg.journeyId === journey.id)
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id.localeCompare(b.id)),
    ),
    travelStays(owner).where('journeyId', '=', journey.id).orderBy('checkIn').execute(),
  ]);
  return {
    ...journey,
    segments: segments.map((segment) => ({
      ...segment,
      nights: daysBetween(segment.arrivalDate, segment.departureDate),
    })),
    legs,
    stays,
  };
}

export async function listTravelSegments(
  owner: string,
  input: {
    limit: number;
    offset: number;
    journeyId?: string;
    place?: string;
    from?: string;
    to?: string;
  },
) {
  const [rows, journeys, placeById] = await Promise.all([
    db
      .selectFrom('app.travelJourneySegments')
      .selectAll()
      .where('ownerUserid', '=', owner)
      .execute(),
    db
      .selectFrom('app.travelJourneys')
      .select(['id', 'name', 'startDate'])
      .where('ownerUserid', '=', owner)
      .execute(),
    placesById(owner),
  ]);
  const journeyById = new Map(journeys.map((journey) => [journey.id, journey]));
  const filtered = rows
    .filter((segment) => {
      const place = placeById.get(segment.placeId);
      return (
        (!input.journeyId || segment.journeyId === input.journeyId) &&
        (!input.place || norm(place?.place) === norm(input.place)) &&
        inRange(segment.arrivalDate, segment.departureDate, input.from, input.to)
      );
    })
    .sort(
      (a, b) =>
        (journeyById.get(a.journeyId)?.startDate ?? '').localeCompare(
          journeyById.get(b.journeyId)?.startDate ?? '',
        ) || a.seq - b.seq,
    );
  const mapped = filtered.map((segment) => ({
    ...segment,
    place: placeById.get(segment.placeId)?.place ?? null,
    country: placeById.get(segment.placeId)?.country ?? null,
    journeyName: journeyById.get(segment.journeyId)?.name ?? null,
    nights: daysBetween(segment.arrivalDate, segment.departureDate),
  }));
  const { items: segments, ...page } = paginate(mapped, input);
  return { segments, ...page };
}

export async function getTravelSegment(owner: string, input: { id: string }) {
  const segment = await segmentsWithPlace(owner)
    .innerJoin('app.travelJourneys as j', 'j.id', 's.journeyId')
    .select('j.name as journeyName')
    .where('s.id', '=', input.id)
    .executeTakeFirst();
  if (!segment) return null;
  const [legs, stays] = await Promise.all([
    allTransport(owner).then((rows) =>
      rows
        .filter((leg) => leg.depSegmentId === segment.id || leg.arrSegmentId === segment.id)
        .sort((a, b) => compareNullableDate(a.date, b.date) || a.id.localeCompare(b.id)),
    ),
    travelStays(owner).where('segmentId', '=', segment.id).orderBy('checkIn').execute(),
  ]);
  return {
    ...segment,
    nights: daysBetween(segment.arrivalDate, segment.departureDate),
    departingLegs: legs.filter((leg) => leg.depSegmentId === segment.id),
    arrivingLegs: legs.filter((leg) => leg.arrSegmentId === segment.id),
    stays,
  };
}

export async function listTravelPlaces(
  owner: string,
  input: {
    limit: number;
    offset: number;
    archived: boolean;
    status?: string;
    country?: string;
    type?: string;
    query?: string;
    hasResidence?: boolean;
    currentlyHome?: boolean;
  },
) {
  const rows = (await decoratedPlaces(owner))
    .filter(
      (place) =>
        (input.archived || !place.archived) &&
        (!input.status || place.status === input.status) &&
        (!input.country || norm(place.country) === norm(input.country)) &&
        (!input.type || place.type === input.type) &&
        (!input.query ||
          includes(place.place, input.query) ||
          includes(place.notes, input.query)) &&
        (input.hasResidence === undefined || place.relationships.livedIn === input.hasResidence) &&
        (input.currentlyHome === undefined ||
          place.relationships.currentlyHome === input.currentlyHome),
    )
    .sort(
      (a, b) => (a.country ?? '').localeCompare(b.country ?? '') || a.place.localeCompare(b.place),
    );
  const { items: places, ...page } = paginate(rows, input);
  return { places, ...page };
}

export async function getTravelPlace(owner: string, input: { id: string }) {
  const place = (await decoratedPlaces(owner)).find((row) => row.id === input.id);
  if (!place) return null;
  const [segments, residences] = await Promise.all([
    db
      .selectFrom('app.travelJourneySegments as s')
      .innerJoin('app.travelJourneys as j', 'j.id', 's.journeyId')
      .select([
        's.id',
        's.arrivalDate',
        's.departureDate',
        's.seq',
        'j.id as journeyId',
        'j.name as journeyName',
      ])
      .where('s.ownerUserid', '=', owner)
      .where('s.placeId', '=', place.id)
      .orderBy('s.arrivalDate')
      .execute(),
    listPlaceResidences(owner, { limit: 200, offset: 0, placeId: place.id }).then(
      (result) => result.residences,
    ),
  ]);
  return {
    ...place,
    visitHistory: segments,
    residences,
    ...(place.status === 'Visited' && !segments.length ? { visitedWithoutSegment: true } : {}),
  };
}

export async function listTravelTransport(
  owner: string,
  input: {
    limit: number;
    offset: number;
    mode?: string;
    carrier?: string;
    from?: string;
    to?: string;
    journeyId?: string;
    bookingRef?: string;
    fromDate?: string;
    toDate?: string;
  },
) {
  const rows = await allTransport(owner);
  const airportMatch = (
    leg: (typeof rows)[number],
    endpoint: 'origin' | 'destination',
    query?: string,
  ) =>
    !query ||
    [leg[endpoint], leg[`${endpoint}Name`], leg[`${endpoint}Place`], leg[`${endpoint}City`]].some(
      (value) => includes(value, query),
    );
  const filtered = rows.filter(
    (leg) =>
      (!input.mode || leg.mode === input.mode) &&
      includes(leg.carrier, input.carrier) &&
      airportMatch(leg, 'origin', input.from) &&
      airportMatch(leg, 'destination', input.to) &&
      (!input.journeyId || leg.journeyId === input.journeyId) &&
      (!input.bookingRef || norm(leg.bookingRef) === norm(input.bookingRef)) &&
      (!input.fromDate || (leg.date ?? '') >= input.fromDate) &&
      (!input.toDate || (leg.date ?? '9999') <= input.toDate),
  );
  filtered.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id.localeCompare(b.id));
  const { items: transport, ...page } = paginate(filtered, input);
  return { transport, ...page };
}

export async function listTravelStays(
  owner: string,
  input: {
    limit: number;
    offset: number;
    city?: string;
    segmentId?: string;
    journeyId?: string;
    evidence?: string;
  },
) {
  const rows = (await travelStays(owner).execute())
    .filter(
      (stay) =>
        includes(stay.city, input.city) &&
        (!input.segmentId || stay.segmentId === input.segmentId) &&
        (!input.journeyId || stay.journeyId === input.journeyId) &&
        (!input.evidence || stay.evidence === input.evidence),
    )
    .sort((a, b) => compareNullableDate(a.checkIn, b.checkIn) || a.id.localeCompare(b.id));
  const { items: stays, ...page } = paginate(rows, input);
  return { stays, ...page };
}

export async function lookupTravelBooking(
  owner: string,
  input: { bookingRef: string; partial: boolean; limit: number; offset: number },
) {
  const [transport, stays] = await Promise.all([allTransport(owner), travelStays(owner).execute()]);
  const match = (value: string | null) =>
    value !== null &&
    (input.partial ? includes(value, input.bookingRef) : norm(value) === norm(input.bookingRef));
  const combined = [
    ...transport
      .filter((row) => match(row.bookingRef))
      .map((row) => ({ ...row, entityType: 'transport' })),
    ...stays.filter((row) => match(row.bookingRef)).map((row) => ({ ...row, entityType: 'stay' })),
  ].sort(
    (a, b) =>
      String(a.bookingRef).localeCompare(String(b.bookingRef)) ||
      String(a.id).localeCompare(String(b.id)),
  );
  const { items, ...page } = paginate(combined, input);
  return {
    transport: items.filter((row) => row.entityType === 'transport'),
    stays: items.filter((row) => row.entityType === 'stay'),
    ...page,
  };
}

export async function getTravelWishlist(owner: string, input: Page) {
  const [places, stays, ideas] = await Promise.all([
    travelPlaces(owner, { wantedOnly: true }),
    travelStays(owner).where('evidence', '=', 'want').orderBy('checkIn').execute(),
    db
      .selectFrom('app.travelIdeas')
      .selectAll()
      .where('ownerUserid', '=', owner)
      .where('type', '=', 'experience')
      .where('status', '=', 'open')
      .orderBy('idea')
      .execute(),
  ]);
  const byCountry = [...Map.groupBy(places, (place) => place.country ?? '')].map(
    ([country, places]) => ({ country, count: places.length, places }),
  );
  const { items: groups, ...page } = paginate(byCountry, input);
  return {
    places: { groups, ...page },
    stays: paginate(stays, input),
    ideas: paginate(ideas, input),
  };
}

export async function listTravelIdeas(
  owner: string,
  input: { limit: number; offset: number; status?: string; type?: string },
) {
  const rows = await db
    .selectFrom('app.travelIdeas')
    .selectAll()
    .where('ownerUserid', '=', owner)
    .execute();
  const filtered = rows
    .filter(
      (idea) =>
        (!input.status || idea.status === input.status) &&
        (!input.type || idea.type === input.type),
    )
    .sort((a, b) => a.idea.localeCompare(b.idea));
  const { items: ideas, ...page } = paginate(filtered, input);
  return { ideas, ...page };
}
