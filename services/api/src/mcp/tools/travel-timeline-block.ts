import { MAX_TIMELINE_ITEMS, type BlockDraft } from '@hominem/chat';
import { z } from 'zod';

import { daySpan } from './block-dates';

const eventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('segment'),
    place: z.string().nullable(),
    country: z.string().nullable(),
    arrivalDate: z.iso.date().nullable(),
    departureDate: z.iso.date().nullable(),
    nights: z.number().nullable(),
  }),
  z.object({
    type: z.literal('home_gap'),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    days: z.number().nullable(),
    home: z.object({ place: z.string().nullable() }).nullable(),
  }),
]);

const outputSchema = z.object({ events: z.array(eventSchema), total: z.number().int() });

type Event = z.infer<typeof eventSchema>;

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

function item(event: Event) {
  const [from, to] =
    event.type === 'segment'
      ? [event.arrivalDate, event.departureDate]
      : [event.startDate, event.endDate];
  const length =
    event.type === 'segment'
      ? event.nights === null
        ? null
        : count(event.nights, 'night')
      : event.days === null
        ? null
        : count(event.days, 'day');
  const title =
    event.type === 'segment'
      ? (event.place ?? 'Unknown place')
      : event.home?.place
        ? `Home in ${event.home.place}`
        : 'Home';
  const where = event.type === 'segment' ? event.country : null;
  const detail = [where, length].filter(Boolean).join(' · ');
  const year = (to ?? from)?.slice(0, 4);
  return {
    from,
    to,
    time: from && to ? `${daySpan(from, to)}, ${year}` : undefined,
    title,
    detail: detail || undefined,
  };
}

/** Trips and the stretches at home between them. The latest ones, when there are too many. */
export function travelTimelineBlock(output: unknown): BlockDraft | null {
  const parsed = outputSchema.safeParse(output);
  if (!parsed.success || parsed.data.events.length === 0) {
    return null;
  }
  const items = parsed.data.events.slice(-MAX_TIMELINE_ITEMS).map(item);
  const first = items.find((entry) => entry.from)?.from;
  const last = items.findLast((entry) => entry.to)?.to;
  const listed = items.map((entry) =>
    entry.time ? `${entry.title} (${entry.time})` : entry.title,
  );

  return {
    type: 'timeline',
    version: 1,
    fallback: `Travel timeline: ${listed.join(', ')}.`,
    data: {
      title: 'Travel timeline',
      subtitle: first && last ? `${daySpan(first, last)}, ${last.slice(0, 4)}` : undefined,
      items: items.map(({ time, title, detail }) => ({ time, title, detail })),
      totalItems: parsed.data.total,
    },
  };
}
