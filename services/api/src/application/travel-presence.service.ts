import { db } from '@hominem/db/core';

import type { TravelPresenceEvidence } from '../schemas/travel-read.schema';
import { compareNullableDate } from './travel-read.service';

const normalizeCountryLabel = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim();
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryNamesByCode = new Map<string, string>();
const countryCodesByName = new Map<string, string>();
for (let first = 65; first <= 90; first++) {
  for (let second = 65; second <= 90; second++) {
    const code = String.fromCharCode(first, second);
    const name = regionNames.of(code);
    if (!name || name === code || name === 'Unknown Region') continue;
    countryNamesByCode.set(code, name);
    const normalizedName = normalizeCountryLabel(name);
    if (!countryCodesByName.has(normalizedName)) countryCodesByName.set(normalizedName, code);
  }
}
const countryAliases = new Map<string, string>([
  ['gb', 'GB'],
  ['uk', 'GB'],
  ['united kingdom', 'GB'],
  ['us', 'US'],
  ['usa', 'US'],
  ['united states', 'US'],
  ['united states of america', 'US'],
]);
const resolveCountryCode = (name: string | null, code: string | null) => {
  const normalizedCode = normalizeCountryLabel(code ?? '');
  const normalizedName = normalizeCountryLabel(name ?? '');
  return (
    countryAliases.get(normalizedCode) ??
    countryAliases.get(normalizedName) ??
    (countryNamesByCode.has(normalizedCode.toUpperCase()) ? normalizedCode.toUpperCase() : null) ??
    countryCodesByName.get(normalizedName) ??
    null
  );
};

type Location = { country: string | null; countryCode: string | null };
type PlaceEvidence = {
  placeId: string | null;
  name: string;
  locationType: 'place' | 'airport';
  evidence: TravelPresenceEvidence[];
};
type Countries = Map<
  string,
  { country: string; countryCode: string; places: Map<string, PlaceEvidence> }
>;

const evidenceOrder = ['stop', 'layover', 'visit', 'residence'] as const;

type Found = {
  location: Location;
  place: Omit<PlaceEvidence, 'evidence'>;
  evidence: TravelPresenceEvidence;
};

function addEvidence(countries: Countries, { location, place, evidence }: Found) {
  const { country, countryCode } = location;
  const key = resolveCountryCode(country, countryCode);
  if (!key) return;
  const entry = countries.get(key) ?? {
    country: countryNamesByCode.get(key) ?? country ?? key,
    countryCode: key,
    places: new Map<string, PlaceEvidence>(),
  };
  countries.set(key, entry);
  const placeKey = place.placeId ?? `${place.locationType}:${place.name.toLocaleLowerCase()}`;
  const known = entry.places.get(placeKey) ?? { ...place, evidence: [] };
  entry.places.set(placeKey, known);
  known.evidence.push(evidence);
}

type PlaceRecord = Location & { placeId: string; name: string };

async function placeRecords(owner: string): Promise<Found[]> {
  const [stops, visits, periods] = await Promise.all([
    db
      .selectFrom('app.travelJourneySegments as s')
      .innerJoin('app.travelJourneys as j', 'j.id', 's.journeyId')
      .innerJoin('app.places as p', 'p.id', 's.placeId')
      .select([
        'p.id as placeId',
        'p.name',
        'p.country',
        'p.countryCode',
        's.id as id',
        's.arrivalDate',
        's.departureDate',
        'j.id as journeyId',
        'j.name as journeyName',
      ])
      .where('s.ownerUserid', '=', owner)
      .execute(),
    db
      .selectFrom('app.placeVisits as v')
      .innerJoin('app.places as p', 'p.id', 'v.placeId')
      .select([
        'p.id as placeId',
        'p.name',
        'p.country',
        'p.countryCode',
        'v.id as id',
        'v.visitedAt',
        'v.purpose',
        'v.source',
      ])
      .where('v.ownerUserid', '=', owner)
      .where('v.placeId', 'is not', null)
      .execute(),
    db
      .selectFrom('app.placeResidencePeriods as rp')
      .innerJoin('app.placeResidences as r', 'r.id', 'rp.residenceId')
      .innerJoin('app.places as p', 'p.id', 'r.placeId')
      .select([
        'p.id as placeId',
        'p.name',
        'p.country',
        'p.countryCode',
        'r.id as residenceId',
        'rp.id as periodId',
        'rp.startDate',
        'rp.endDate',
        'rp.ongoing',
        'rp.precision',
      ])
      .where('r.ownerUserid', '=', owner)
      .execute(),
  ]);
  const found = (
    { placeId, name, country, countryCode }: PlaceRecord,
    evidence: TravelPresenceEvidence,
  ): Found => ({
    location: { country, countryCode },
    place: { placeId, name, locationType: 'place' },
    evidence,
  });
  return [
    ...stops.map(({ placeId, name, country, countryCode, ...stop }) =>
      found({ placeId, name, country, countryCode }, { type: 'stop', ...stop }),
    ),
    ...visits.map(({ placeId, name, country, countryCode, ...visit }) =>
      found({ placeId, name, country, countryCode }, { type: 'visit', ...visit }),
    ),
    ...periods.map(({ placeId, name, country, countryCode, ...period }) =>
      found({ placeId, name, country, countryCode }, { type: 'residence', ...period }),
    ),
  ];
}

async function airportsByCode(owner: string, airportCodes: string[]) {
  const [airportReference, airportCuration] = airportCodes.length
    ? await Promise.all([
        db
          .selectFrom('app.travelAirportReference')
          .selectAll()
          .where('code', 'in', airportCodes)
          .execute(),
        db
          .selectFrom('app.travelAirports')
          .selectAll()
          .where('ownerUserid', '=', owner)
          .where('code', 'in', airportCodes)
          .execute(),
      ])
    : [[], []];

  const referencesByCode = Map.groupBy(airportReference, (airport) =>
    String(airport.code).toUpperCase(),
  );
  const curationByCode = new Map(
    airportCuration.map((airport) => [airport.code.toUpperCase(), airport]),
  );
  const airportByCode = new Map<
    string,
    Record<'name' | 'city' | 'country' | 'servesPlace', string | null>
  >();
  for (const code of new Set([...referencesByCode.keys(), ...curationByCode.keys()])) {
    const curation = curationByCode.get(code);
    const references = referencesByCode.get(code) ?? [];
    const selectedReference = curation?.standalone
      ? undefined
      : (references.find((airport) => airport.id === curation?.referenceAirportId) ??
        [...references].sort(
          (a, b) =>
            Number(b.scheduledService) - Number(a.scheduledService) ||
            Number(b.active) - Number(a.active) ||
            String(a.sourceId).localeCompare(String(b.sourceId)),
        )[0]);
    airportByCode.set(code, {
      name: curation?.name ?? selectedReference?.name ?? null,
      city: curation?.city ?? selectedReference?.city ?? null,
      country: curation?.country ?? selectedReference?.country ?? null,
      servesPlace: curation?.servesPlace ?? selectedReference?.city ?? curation?.city ?? null,
    });
  }
  return airportByCode;
}

async function airLegs(owner: string) {
  return db
    .selectFrom('app.travelTransport')
    .select([
      'id',
      'journeyId',
      'date',
      'createdAt',
      'origin',
      'destination',
      'arrSegmentId',
      'depSegmentId',
    ])
    .where('ownerUserid', '=', owner)
    .where('mode', '=', 'air')
    .execute();
}

type Leg = Awaited<ReturnType<typeof airLegs>>[number];

/** Flights in one journey that continue from the airport the last one landed at. */
function connections(flights: Leg[]) {
  const ordered = [...flights].sort(
    (a, b) =>
      compareNullableDate(a.date, b.date) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
  return ordered.slice(1).flatMap((outbound, index) => {
    const inbound = ordered[index];
    const code = inbound.destination.trim().toUpperCase();
    const connected =
      inbound.date &&
      outbound.date &&
      inbound.date <= outbound.date &&
      code === outbound.origin.trim().toUpperCase() &&
      !inbound.arrSegmentId &&
      !outbound.depSegmentId;
    return connected ? [{ code, inbound, outbound }] : [];
  });
}

async function layoverRecords(owner: string): Promise<Found[]> {
  const [transports, places, journeys] = await Promise.all([
    airLegs(owner),
    db
      .selectFrom('app.places')
      .select(['id', 'name', 'country', 'countryCode'])
      .where('ownerUserid', '=', owner)
      .execute(),
    db
      .selectFrom('app.travelJourneys')
      .select(['id', 'name'])
      .where('ownerUserid', '=', owner)
      .execute(),
  ]);
  const airportByCode = await airportsByCode(owner, [
    ...new Set(transports.flatMap(({ origin, destination }) => [origin, destination])),
  ]);
  const journeyNames = new Map(journeys.map((journey) => [journey.id, journey.name]));
  const found: Found[] = [];
  for (const [journeyId, flights] of Map.groupBy(transports, (flight) => flight.journeyId)) {
    for (const { code, inbound, outbound } of connections(flights)) {
      const airport = airportByCode.get(code);
      if (!airport?.country) continue;
      const name = airport.servesPlace ?? airport.city ?? airport.name ?? code;
      const countryCode = resolveCountryCode(airport.country, airport.country);
      const country = (countryCode && countryNamesByCode.get(countryCode)) || airport.country;
      const matches = places.filter(
        (place) =>
          place.name.toLocaleLowerCase() === name.toLocaleLowerCase() &&
          resolveCountryCode(place.country, place.countryCode) ===
            resolveCountryCode(country, countryCode),
      );
      const match = matches.length === 1 ? matches[0] : null;
      found.push({
        location: {
          country: match?.country ?? country,
          countryCode: match?.countryCode ?? countryCode,
        },
        place: { placeId: match?.id ?? null, name, locationType: match ? 'place' : 'airport' },
        evidence: {
          type: 'layover',
          airportCode: code,
          airportName: airport.name,
          journeyId,
          journeyName: journeyNames.get(journeyId) ?? 'Journey',
          arrivalTransportId: inbound.id,
          departureTransportId: outbound.id,
          date: inbound.date,
        },
      });
    }
  }
  return found;
}

function typesIn(present: Iterable<TravelPresenceEvidence['type']>) {
  const types = new Set(present);
  return evidenceOrder.filter((type) => types.has(type));
}

function sortedPlaces(places: Iterable<PlaceEvidence>) {
  return [...places]
    .map((place) => ({
      ...place,
      evidence: place.evidence.sort(
        (a, b) =>
          evidenceOrder.indexOf(a.type) - evidenceOrder.indexOf(b.type) ||
          JSON.stringify(a).localeCompare(JSON.stringify(b)),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listTravelCountries(owner: string) {
  const countries: Countries = new Map();
  const [records, layovers] = await Promise.all([placeRecords(owner), layoverRecords(owner)]);
  for (const found of [...records, ...layovers]) addEvidence(countries, found);
  const rows = [...countries.values()]
    .sort((a, b) => a.country.localeCompare(b.country))
    .map(({ country, countryCode, places }) => {
      const placeRows = sortedPlaces(places.values());
      const evidenceTypes = typesIn(
        placeRows.flatMap((place) => place.evidence.map((evidence) => evidence.type)),
      );
      return { country, countryCode, places: placeRows, evidenceTypes };
    });
  return { countries: rows, evidenceTypes: typesIn(rows.flatMap((row) => row.evidenceTypes)) };
}
