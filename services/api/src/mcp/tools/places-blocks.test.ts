import { parseBlock } from '@hominem/chat';
import { describe, expect, it } from 'vitest';

import {
  placesListGetBlock,
  placesListsBlock,
  placesMyVisitsBlock,
  savedPlacesBlock,
} from './places-blocks';

const user = { id: 'user-1', email: 'test@hominem.localhost', name: 'Test User' };

const place = (overrides: Record<string, unknown> = {}) => ({
  id: 'place-1',
  userId: user.id,
  name: 'Borough Market',
  description: null,
  address: '8 Southwark St, London SE1 1TL, UK',
  latitude: 51.5055,
  longitude: -0.091,
  imageUrl: null,
  googleMapsId: 'google-1',
  rating: null,
  priceLevel: null,
  photos: null,
  types: null,
  websiteUri: null,
  phoneNumber: null,
  businessStatus: null,
  openingHours: null,
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
  ...overrides,
});

const listPlace = (overrides: Record<string, unknown> = {}) => ({
  id: 'list-place-1',
  placeId: 'place-1',
  description: null,
  itemAddedAt: '2026-12-29T00:00:00.000Z',
  googleMapsId: 'google-1',
  name: 'Borough Market',
  imageUrl: null,
  photos: null,
  types: null,
  type: 'PLACE',
  latitude: 51.5055,
  longitude: -0.091,
  rating: null,
  address: '8 Southwark St, London SE1 1TL, UK',
  addedBy: user,
  ...overrides,
});

const list = (overrides: Record<string, unknown> = {}) => ({
  id: 'list-1',
  name: 'Two Weeks in Europe',
  description: 'London → Paris → Rome with the crew, May 2027',
  ownerId: user.id,
  isPublic: true,
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
  createdBy: user,
  isOwnList: true,
  hasAccess: true,
  places: [listPlace()],
  users: [user],
  ...overrides,
});

describe('places generative UI blocks', () => {
  it('renders saved places as a list block', () => {
    const block = savedPlacesBlock({
      places: [place(), place({ id: 'place-2', name: 'Roscioli' })],
      count: 2,
    });

    expect(parseBlock({ ...block, id: 'block-1' }).status).toBe('ready');
    expect(block).toMatchObject({
      type: 'list',
      data: {
        title: 'Saved places',
        subtitle: '2 places',
        rows: [
          {
            id: 'place-1',
            title: 'Borough Market',
            subtitle: '8 Southwark St, London SE1 1TL, UK',
          },
          { id: 'place-2', title: 'Roscioli' },
        ],
      },
    });
    expect(savedPlacesBlock({ places: [], count: 0 })).toBeNull();
  });

  it('renders lists and their places as list blocks', () => {
    const listsBlock = placesListsBlock({ lists: [list()], count: 1 });
    expect(parseBlock({ ...listsBlock, id: 'block-lists' }).status).toBe('ready');
    expect(listsBlock).toMatchObject({
      data: {
        title: 'Places lists',
        subtitle: '1 list',
        rows: [
          {
            id: 'list-1:place-1',
            group: 'Two Weeks in Europe',
            title: 'Borough Market',
            subtitle: '8 Southwark St, London SE1 1TL, UK',
          },
        ],
        totalRows: 1,
      },
    });

    const detailBlock = placesListGetBlock({ list: list() });
    expect(parseBlock({ ...detailBlock, id: 'block-detail' }).status).toBe('ready');
    expect(detailBlock).toMatchObject({
      data: {
        title: 'Two Weeks in Europe',
        rows: [
          {
            id: 'place-1',
            title: 'Borough Market',
            subtitle: '8 Southwark St, London SE1 1TL, UK',
          },
        ],
      },
    });
    expect(placesListGetBlock({ list: null })).toBeNull();
  });

  it('renders visits as a list block with dates and ratings', () => {
    const block = placesMyVisitsBlock({
      count: 1,
      visits: [
        {
          id: 'visit-1',
          placeId: 'place-1',
          title: 'Dinner at Roscioli',
          description: null,
          date: '2026-05-14',
          visitNotes: null,
          visitRating: 5,
          visitReview: null,
          tags: [],
          people: [],
          createdAt: '2026-05-14T00:00:00.000Z',
          updatedAt: '2026-05-14T00:00:00.000Z',
          place: {
            id: 'place-1',
            name: 'Roscioli',
            address: 'Via dei Giubbonari 21, Roma',
            latitude: null,
            longitude: null,
            imageUrl: null,
          },
        },
      ],
    });

    expect(parseBlock({ ...block, id: 'block-visits' }).status).toBe('ready');
    expect(block).toMatchObject({
      type: 'list',
      data: {
        title: 'My visits',
        subtitle: '1 visit',
        rows: [
          {
            id: 'visit-1',
            title: 'Dinner at Roscioli',
            subtitle: 'Roscioli · Via dei Giubbonari 21, Roma',
            date: '2026-05-14',
            value: { kind: 'text', text: '★ 5.0' },
          },
        ],
      },
    });
  });
});
