import type { PlaceDetailOutput, PlaceList } from '@hominem/rpc/types';

export const boroughMarket: PlaceDetailOutput = {
  address: '8 Southwark St, London SE1 1TL, UK',
  businessStatus: null,
  createdAt: '2026-12-29T00:00:00.000Z',
  description: null,
  googleMapsId: 'manual-borough-market',
  id: 'place-1',
  imageUrl: null,
  latitude: 51.5055,
  longitude: -0.091,
  name: 'Borough Market',
  openingHours: 'Tue to Sun',
  phoneNumber: '+44 20 7407 1002',
  photos: null,
  priceLevel: null,
  rating: 4.6,
  types: ['food_market'],
  updatedAt: '2026-12-29T00:00:00.000Z',
  userId: 'user-1',
  websiteUri: 'https://boroughmarket.org.uk/',
};

const ana = { email: 'ana@example.com', id: 'user-2', image: null, name: 'Ana' };

/** A shared list holding a place the other person saved. */
export const sharedList: PlaceList = {
  createdAt: '2026-12-29T00:00:00.000Z',
  createdBy: ana,
  description: null,
  hasAccess: true,
  id: 'list-1',
  isOwnList: false,
  isPublic: false,
  name: 'Rome',
  ownerId: 'user-2',
  places: [
    {
      addedBy: ana,
      address: 'Via dei Giubbonari 21, Roma',
      description: null,
      googleMapsId: 'google-1',
      id: 'item-1',
      imageUrl: null,
      itemAddedAt: '2026-12-29T00:00:00.000Z',
      latitude: 41.8945,
      longitude: 12.474,
      name: 'Roscioli',
      photos: null,
      placeId: 'place-9',
      rating: null,
      type: 'PLACE',
      types: null,
    },
  ],
  updatedAt: '2026-12-29T00:00:00.000Z',
  users: [ana],
};

export const ownList: PlaceList = {
  ...sharedList,
  createdBy: { email: 'me@example.com', id: 'user-1', image: null, name: 'Me' },
  id: 'list-2',
  isOwnList: true,
  isPublic: true,
  name: 'Bankside',
  ownerId: 'user-1',
  places: [],
};

export const pendingInvite = {
  id: 'invite-1',
  invitedUserEmail: 'ben@example.com',
  invitingUser: { email: 'ana@example.com', name: 'Ana' },
  list: { name: 'Rome' },
  listId: 'list-1',
  status: 'pending',
  token: 'token-1',
};

/** Logged with a time of day, as visits from elsewhere can be. */
export const visit = {
  createdAt: '2026-05-14T18:30:00.000Z',
  date: '2026-05-14T18:30:00.000Z',
  description: null,
  id: 'visit-1',
  people: [],
  placeId: 'place-1',
  tags: [],
  title: 'Dinner',
  updatedAt: '2026-05-14T18:30:00.000Z',
  visitNotes: 'Go early',
  visitRating: 4,
  visitReview: null,
};

/** One visit to a place that is still saved, and an older one whose place is gone. */
export const pastVisits = [
  {
    ...visit,
    people: ['Ana'],
    place: {
      address: boroughMarket.address,
      id: boroughMarket.id,
      imageUrl: null,
      latitude: boroughMarket.latitude,
      longitude: boroughMarket.longitude,
      name: boroughMarket.name,
    },
    tags: ['lunch'],
  },
  {
    ...visit,
    date: '2026-03-02T00:00:00.000Z',
    id: 'visit-2',
    placeId: '',
    title: 'Pop-up bakery',
    visitRating: null,
  },
];
