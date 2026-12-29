import { MAX_LIST_ROWS, type BlockDraft } from '@hominem/chat';

import {
  myVisitsOutputSchema,
  placeListGetOutputSchema,
  placeListOutputSchema,
  placeListsOutputSchema,
} from '../../schemas/places-mcp.schema';

const countLabel = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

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
      subtitle: countLabel(parsed.data.count, 'place'),
      rows: places.slice(0, MAX_LIST_ROWS).map((place) => ({
        id: place.id,
        title: place.name,
        subtitle: optionalText(place.address),
        value: ratingValue(place.rating),
      })),
      totalRows: parsed.data.count,
    },
  };
}

/** The user's Places lists, grouped with their places, as a generative UI list. */
export function placesListsBlock(output: unknown): BlockDraft | null {
  const parsed = placeListsOutputSchema.safeParse(output);
  if (!parsed.success || parsed.data.lists.length === 0) return null;
  const lists = parsed.data.lists;
  const rows = lists.flatMap((list) =>
    list.places.map((place) => ({
      id: `${list.id}:${place.placeId || place.id}`,
      group: list.name,
      title: place.name,
      subtitle: optionalText(place.address),
      value: ratingValue(place.rating),
    })),
  );
  const totalRows = rows.length;

  return {
    type: 'list',
    version: 1,
    fallback: `Places lists: ${lists
      .map((list) => `${list.name} (${countLabel(list.places.length, 'place')})`)
      .join(', ')}.`,
    data: {
      title: 'Places lists',
      subtitle: countLabel(parsed.data.count, 'list'),
      rows: rows.slice(0, MAX_LIST_ROWS),
      totalRows,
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
      title: list.name,
      subtitle: optionalText(list.description),
      rows: places.slice(0, MAX_LIST_ROWS).map((place) => ({
        id: place.placeId || place.id,
        title: place.name,
        subtitle: optionalText(place.address),
        value: ratingValue(place.rating),
      })),
      totalRows: places.length,
    },
  };
}

/** The user's logged visits as a generative UI list. */
export function placesMyVisitsBlock(output: unknown): BlockDraft | null {
  const parsed = myVisitsOutputSchema.safeParse(output);
  if (!parsed.success || parsed.data.visits.length === 0) return null;
  const visits = parsed.data.visits;

  return {
    type: 'list',
    version: 1,
    fallback: `Places visits: ${visits
      .map((visit) => `${visit.title ?? visit.place?.name ?? 'Visit'} (${visit.date.slice(0, 10)})`)
      .join(', ')}.`,
    data: {
      title: 'My visits',
      subtitle: countLabel(parsed.data.count, 'visit'),
      rows: visits.slice(0, MAX_LIST_ROWS).map((visit) => {
        const place = visit.place;
        const isoDate = visit.date.slice(0, 10);
        return {
          id: visit.id,
          title: visit.title?.trim() || place?.name || 'Visit',
          subtitle:
            [place?.name, optionalText(place?.address)].filter(Boolean).join(' · ') || undefined,
          date: /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : undefined,
          value: ratingValue(visit.visitRating),
        };
      }),
      totalRows: parsed.data.count,
    },
  };
}
