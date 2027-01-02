import type { PlaceCreateInput, PlaceDetailOutput, Visit } from '@hominem/rpc/types';

import type { MapCoordinate } from '~/modules/omiro-maps';
import type { AppleMapPlace } from '~/services/location/apple-maps';
import type { PlaceListItem } from '~/services/places/places-schema';

/** One place on the map or in the sheet, whether it is saved or only found by search. */
export interface MapPlace {
  /** The saved place's id, or Apple's id prefixed with `apple:` for one that is not saved. */
  id: string;
  savedId: string | null;
  name: string;
  address: string | null;
  category: string | null;
  coordinate: MapCoordinate | null;
  rating: number | null;
  /** What saving this place would send; null once it is saved. */
  saveInput: PlaceCreateInput | null;
}

const SAME_PLACE_METERS = 80;

// The web builds Google links from any id without this prefix, and Apple's ids are not Google's.
const appleSourceId = (id: string) => `manual-apple-${id}`.slice(0, 300);

function coordinateOf(place: { latitude: number | null; longitude: number | null }) {
  return place.latitude === null || place.longitude === null
    ? null
    : { latitude: place.latitude, longitude: place.longitude };
}

/** `MKPOICategoryFoodMarket` and `food_market` both read as "Food market". */
export function categoryLabel(raw: string | null | undefined): string | null {
  const words = raw
    ?.replace(/^MKPOICategory/, '')
    .replaceAll('_', ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

export function fromSaved(place: PlaceDetailOutput | PlaceListItem): MapPlace {
  const id = 'placeId' in place ? place.placeId : place.id;
  return {
    id,
    savedId: id,
    name: place.name,
    address: place.address?.trim() || null,
    category: categoryLabel(place.types?.[0]),
    coordinate: coordinateOf(place),
    rating: place.rating,
    saveInput: null,
  };
}

export function fromVisit(place: NonNullable<Visit['place']>): MapPlace {
  return {
    id: place.id,
    savedId: place.id,
    name: place.name,
    address: place.address?.trim() || null,
    category: null,
    coordinate: coordinateOf(place),
    rating: null,
    saveInput: null,
  };
}

export function fromApple(place: AppleMapPlace): MapPlace {
  const category = categoryLabel(place.category);
  return {
    id: `apple:${place.id}`,
    savedId: null,
    name: place.title,
    address: place.address || null,
    category,
    coordinate: { latitude: place.latitude, longitude: place.longitude },
    rating: null,
    saveInput: {
      googleMapsId: appleSourceId(place.id),
      name: place.title,
      address: place.address || null,
      latitude: place.latitude,
      longitude: place.longitude,
      phoneNumber: place.phoneNumber ?? null,
      websiteUri: place.websiteUri ?? null,
      types: category ? [category.toLowerCase().replaceAll(' ', '_')] : null,
    },
  };
}

const EARTH_RADIUS_METERS = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function metersBetween(a: MapCoordinate, b: MapCoordinate) {
  const halfLat = radians(b.latitude - a.latitude) / 2;
  const halfLng = radians(b.longitude - a.longitude) / 2;
  const h =
    Math.sin(halfLat) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(halfLng) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const nameKey = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();

/** The person's own copy of a place Apple found, so they see their visits and lists, not a blank card. */
export function findSaved(place: MapPlace, saved: readonly MapPlace[]): MapPlace | undefined {
  const { coordinate } = place;
  return saved.find(
    (candidate) =>
      nameKey(candidate.name) === nameKey(place.name) &&
      coordinate !== null &&
      candidate.coordinate !== null &&
      metersBetween(candidate.coordinate, coordinate) < SAME_PLACE_METERS,
  );
}

export function matchesQuery(place: MapPlace, query: string) {
  const haystack = [place.name, place.address, place.category].join(' ').toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
