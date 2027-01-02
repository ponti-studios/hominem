import type { PlaceDetailOutput } from '@hominem/rpc/types';

export function formatRating(rating: number) {
  return `★ ${rating.toFixed(1)}`;
}

// Visit days are stored as UTC midnight, so reading them in local time would show the day before.
const dayFormat = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

export function formatVisitDay(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : dayFormat.format(date);
}

const monthFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  timeZone: 'UTC',
  year: 'numeric',
});

export function formatVisitMonth(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Undated' : monthFormat.format(date);
}

/** "Ana, Ben" as names, without blanks or repeats. */
export function splitNames(text: string) {
  return [
    ...new Set(
      text
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

/** The local calendar day as `YYYY-MM-DD`; `toISOString` would give tomorrow in the evening. */
export function toDayInput(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The same calendar day in local time, for a date picker. */
export function visitDayToLocal(value: string) {
  const [year = 0, month = 1, day = 1] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

const METERS_PER_MILE = 1609.344;
const METERS_PER_FOOT = 0.3048;

const scaled = (value: number) => (value < 10 ? value.toFixed(1) : Math.round(value).toString());

export function formatDistance(meters: number, metric: boolean) {
  if (metric) {
    return meters < 950 ? `${Math.round(meters / 10) * 10} m` : `${scaled(meters / 1000)} km`;
  }
  const miles = meters / METERS_PER_MILE;
  return miles < 0.1
    ? `${Math.round(meters / METERS_PER_FOOT / 10) * 10} ft`
    : `${scaled(miles)} mi`;
}

/** Saved URLs are free text, so only web addresses may be opened or loaded. */
export function webUrl(value: string | null | undefined) {
  const url = value?.trim();
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function placePhotoUrl(place: Pick<PlaceDetailOutput, 'imageUrl' | 'photos'>) {
  return webUrl(place.imageUrl) ?? webUrl(place.photos?.[0]);
}

export function phoneUrl(phoneNumber: string) {
  return `tel:${phoneNumber.replace(/[^\d+]/g, '')}`;
}
