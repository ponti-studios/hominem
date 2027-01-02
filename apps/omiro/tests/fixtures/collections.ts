import type {
  CollectionDetailOutput,
  CollectionItem,
  CollectionMember,
  CollectionSummary,
  InboxOutput,
} from '@hominem/rpc/types';

const STAMP = '2026-12-29T00:00:00.000Z';

export function makeCollection(overrides: Partial<CollectionSummary> = {}): CollectionSummary {
  return {
    createdAt: STAMP,
    description: null,
    id: 'col-1',
    itemCount: 2,
    name: 'Lisbon',
    shared: false,
    updatedAt: STAMP,
    visibility: 'private',
    ...overrides,
  };
}

export function makeItem(overrides: Partial<CollectionItem> = {}): CollectionItem {
  return {
    addedAt: STAMP,
    entityId: 'note-1',
    entityName: 'Packing list',
    entityType: 'notes',
    id: 'item-1',
    note: null,
    sortOrder: null,
    ...overrides,
  };
}

function makeMember(overrides: Partial<CollectionMember> = {}): CollectionMember {
  return {
    acceptedAt: STAMP,
    id: 'member-1',
    invitedAt: STAMP,
    invitedEmail: null,
    role: 'owner',
    userEmail: 'me@example.com',
    userId: 'user-1',
    ...overrides,
  };
}

/** A collection of the signed-in user's, with an editor in it and someone still to answer. */
export const ownDetail: CollectionDetailOutput = {
  collection: makeCollection(),
  items: [
    makeItem(),
    makeItem({
      entityId: 'place-1',
      entityName: 'Time Out Market',
      entityType: 'places',
      id: 'item-2',
      note: 'Go early',
    }),
    makeItem({
      entityId: 'trip-1',
      entityName: 'May',
      entityType: 'travel_journeys',
      id: 'item-3',
    }),
    makeItem({ entityId: 'person-9', entityName: null, entityType: 'people', id: 'item-4' }),
  ],
  members: [
    makeMember({
      acceptedAt: null,
      id: 'member-3',
      invitedEmail: 'ben@example.com',
      role: 'viewer',
      userEmail: null,
      userId: null,
    }),
    makeMember({
      id: 'member-2',
      role: 'editor',
      userEmail: 'ana@example.com',
      userId: 'user-2',
    }),
    makeMember(),
  ],
  viewerRole: 'owner',
};

export const pendingInvite = {
  collection: makeCollection({ id: 'col-9', name: 'Rome', shared: true }),
  invitedAt: STAMP,
  role: 'editor',
};

const inboxItem = {
  entityId: 'note-1',
  id: 'note-1',
  kind: 'note',
  preview: null,
  title: 'Packing list',
  updatedAt: STAMP,
} as const;

/** A newest-first page of the inbox: chats and notes together. */
export const inboxPage: Pick<InboxOutput, 'nextCursor'> & { items: object[] } = {
  items: [
    { ...inboxItem, entityId: 'chat-1', id: 'chat-1', kind: 'chat', title: 'Flights' },
    inboxItem,
    { ...inboxItem, entityId: 'note-2', id: 'note-2', title: 'Budget' },
  ],
  nextCursor: null,
};
