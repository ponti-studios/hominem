import { MAX_LIST_ROWS, type BlockDraft } from '@hominem/chat';

import {
  myVisitsOutputSchema,
  placeCreateOutputSchema,
  placeListGetOutputSchema,
  placeListOutputSchema,
  placeRemoveFromListOutputSchema,
  visitDeleteOutputSchema,
  visitLogOutputSchema,
} from '../../schemas/places-mcp.schema';

const placeHref = (placeId: string) => `/places/${placeId}`;

const optionalText = (value: string | null | undefined) => value?.trim() || undefined;

function ratingValue(rating: number | null | undefined) {
  return rating === null || rating === undefined
    ? undefined
    : { kind: 'text' as const, text: `★ ${rating.toFixed(1)}` };
}

/** Saved places as a generative UI list. */
export function savedPlacesBlock(output: unknown): BlockDraft | null {
  const parsed = placeListOutputSchema.safeParse(output);
  if (!parsed.success || parsed.data.places.length === 0) return null;
  const places = parsed.data.places;

  return {
    type: 'list',
    version: 1,
    fallback: `Saved places: ${places.map((place) => place.name).join(', ')}.`,
    data: {
      title: 'Saved places',
      rows: places.slice(0, MAX_LIST_ROWS).map((place) => ({
        id: place.id,
        title: place.name,
        subtitle: optionalText(place.address),
        value: ratingValue(place.rating),
        href: placeHref(place.id),
      })),
      totalRows: parsed.data.count,
    },
  };
}

/** One Places list with its places, rendered as a generative UI list. */
export function placesListGetBlock(output: unknown): BlockDraft | null {
  const parsed = placeListGetOutputSchema.safeParse(output);
  const list = parsed.success ? parsed.data.list : null;
  if (!list) return null;
  const places = list.places;

  return {
    type: 'list',
    version: 1,
    fallback:
      places.length > 0
        ? `${list.name}: ${places.map((place) => place.name).join(', ')}.`
        : `${list.name} has no places yet.`,
    data: {
      resource: `place-list:${list.id}`,
      title: list.name,
      rows: places.slice(0, MAX_LIST_ROWS).map((place) => ({
        id: place.placeId || place.id,
        title: place.name,
        subtitle: optionalText(place.address),
        value: ratingValue(place.rating),
        href: place.placeId ? placeHref(place.placeId) : undefined,
      })),
      totalRows: places.length,
    },
  };
}

/** The list after a place was removed from it, as a generative UI list. */
export function placeRemoveFromListBlock(output: unknown): BlockDraft | null {
  const parsed = placeRemoveFromListOutputSchema.safeParse(output);
  if (!parsed.success || !parsed.data.list) return null;
  return placesListGetBlock({ list: parsed.data.list });
}

/** A newly saved place, or the lists it was added to, as a generative UI list. */
export function placeCreateBlock(output: unknown): BlockDraft | null {
  const parsed = placeCreateOutputSchema.safeParse(output);
  if (!parsed.success) return null;
  const { place, lists } = parsed.data;

  if (!lists || lists.length === 0) {
    return {
      type: 'list',
      version: 1,
      fallback: `Saved place: ${place.name}.`,
      data: {
        title: 'Saved place',
        rows: [
          {
            id: place.id,
            title: place.name,
            subtitle: optionalText(place.address),
            value: ratingValue(place.rating),
            href: placeHref(place.id),
          },
        ],
        totalRows: 1,
      },
    };
  }

  if (lists.length === 1) {
    return placesListGetBlock({ list: lists[0] });
  }

  const rows = lists.flatMap((list) =>
    list.places.map((item) => ({
      id: `${list.id}:${item.placeId || item.id}`,
      group: list.name,
      title: item.name,
      subtitle: optionalText(item.address),
      value: ratingValue(item.rating),
      href: item.placeId ? placeHref(item.placeId) : undefined,
    })),
  );
  return {
    type: 'list',
    version: 1,
    fallback: `Saved ${place.name} to ${lists.map((list) => list.name).join(', ')}.`,
    data: {
      title: 'Saved to lists',
      rows: rows.slice(0, MAX_LIST_ROWS),
      totalRows: rows.length,
    },
  };
}

type VisitForBlock = {
  id: string;
  title: string | null;
  date: string;
  visitRating: number | null;
  place?: { name: string; address: string | null } | undefined;
};

function visitRow(visit: VisitForBlock) {
  const place = visit.place;
  const isoDate = visit.date.slice(0, 10);
  return {
    id: visit.id,
    title: visit.title?.trim() || place?.name || 'Visit',
    subtitle: [place?.name, optionalText(place?.address)].filter(Boolean).join(' · ') || undefined,
    date: /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : undefined,
    value: ratingValue(visit.visitRating),
  };
}

function myVisitsBlock(visits: VisitForBlock[], count: number): BlockDraft {
  return {
    type: 'list',
    version: 1,
    fallback:
      visits.length > 0
        ? `Places visits: ${visits
            .map(
              (visit) =>
                `${visit.title ?? visit.place?.name ?? 'Visit'} (${visit.date.slice(0, 10)})`,
            )
            .join(', ')}.`
        : 'No visits logged.',
    data: {
      resource: 'place-visits',
      title: 'My visits',
      rows: visits.slice(0, MAX_LIST_ROWS).map(visitRow),
      totalRows: count,
    },
  };
}

/** The user's logged visits as a generative UI list. */
export function placesMyVisitsBlock(output: unknown): BlockDraft | null {
  const parsed = myVisitsOutputSchema.safeParse(output);
  if (!parsed.success || parsed.data.visits.length === 0) return null;
  return myVisitsBlock(parsed.data.visits, parsed.data.count);
}

/** The visits list after a visit was deleted, as a generative UI list. */
export function placeDeleteVisitBlock(output: unknown): BlockDraft | null {
  const parsed = visitDeleteOutputSchema.safeParse(output);
  if (!parsed.success || !parsed.data.visits) return null;
  return myVisitsBlock(parsed.data.visits, parsed.data.count ?? parsed.data.visits.length);
}

/** A logged or updated visit as a generative UI list. */
export function placeVisitBlock(output: unknown): BlockDraft | null {
  const parsed = visitLogOutputSchema.safeParse(output);
  const visit = parsed.success ? parsed.data.visit : null;
  if (!visit) return null;
  const row = visitRow(visit);

  return {
    type: 'list',
    version: 1,
    fallback: `Visit: ${row.title} (${row.date ?? visit.date.slice(0, 10)}).`,
    data: {
      title: 'My visits',
      rows: [row],
      totalRows: 1,
    },
  };
}
