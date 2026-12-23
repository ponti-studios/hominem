import { parseBlock } from '@hominem/chat';
import { describe, expect, it } from 'vitest';

import { travelTimelineBlock } from './travel-timeline-block';

const stop = (place: string, arrivalDate: string, departureDate: string) => ({
  type: 'segment',
  place,
  country: 'Portugal',
  arrivalDate,
  departureDate,
  nights: 1,
});

describe('travelTimelineBlock', () => {
  it('lists stops and time at home in order', () => {
    const block = travelTimelineBlock({
      total: 2,
      events: [
        stop('Lisbon', '2026-03-03', '2026-03-04'),
        {
          type: 'home_gap',
          startDate: '2026-03-04',
          endDate: '2026-04-02',
          days: 29,
          home: { place: 'London' },
        },
      ],
    });

    expect(block?.data).toEqual({
      title: 'Travel timeline',
      subtitle: 'Mar 3 – Apr 2, 2026',
      items: [
        { time: 'Mar 3 – Mar 4, 2026', title: 'Lisbon', detail: 'Portugal · 1 night' },
        { time: 'Mar 4 – Apr 2, 2026', title: 'Home in London', detail: '29 days' },
      ],
      totalItems: 2,
    });
    expect(parseBlock({ ...block, id: 'a' }).status).toBe('ready');
  });

  it('keeps the latest items when there are too many, and says how many matched', () => {
    const events = Array.from({ length: 20 }, (_, index) =>
      stop(`Stop ${index}`, '2026-01-01', '2026-01-02'),
    );

    const block = travelTimelineBlock({ total: 20, events });

    expect(block).toMatchObject({ data: { totalItems: 20 } });
    expect(block?.type === 'timeline' && block.data.items.map((entry) => entry.title)).toEqual(
      Array.from({ length: 12 }, (_, index) => `Stop ${index + 8}`),
    );
  });

  it('has no card for no travel', () => {
    expect(travelTimelineBlock({ total: 0, events: [] })).toBeNull();
  });
});
