import type { IconName } from '~/components/ui/icon';
import type { CollectionDetail } from '~/services/collections/collections-schema';
import { getContentRoute, getPlaceRoute } from '~/services/navigation/routes';

export type CollectionItem = CollectionDetail['items'][number];
export type CollectionMember = CollectionDetail['members'][number];

const KINDS: Record<CollectionItem['entityType'], { icon: IconName; label: string }> = {
  notes: { icon: 'doc.text', label: 'Note' },
  people: { icon: 'person.crop.circle', label: 'Person' },
  places: { icon: 'mappin.and.ellipse', label: 'Place' },
  possessions: { icon: 'archivebox', label: 'Thing' },
  residence: { icon: 'location', label: 'Home' },
  travel_airports: { icon: 'paperplane', label: 'Airport' },
  travel_ideas: { icon: 'sparkles', label: 'Travel idea' },
  travel_journey_segments: { icon: 'mappin.and.ellipse', label: 'Stop' },
  travel_journeys: { icon: 'globe', label: 'Trip' },
  travel_stays: { icon: 'bookmark', label: 'Stay' },
  travel_transport: { icon: 'arrow.triangle.turn.up.right.diamond', label: 'Transport' },
};

export const kindOf = (item: Pick<CollectionItem, 'entityType'>) => KINDS[item.entityType];

/**
 * The screen an item opens, if Omiro has one. The API names only what the reader owns, so an item
 * without a name is someone else's and would not open.
 */
export function routeOf({ entityId, entityName, entityType }: CollectionItem): string | null {
  if (entityName === null) {
    return null;
  }
  switch (entityType) {
    case 'notes':
      return getContentRoute('note', entityId);
    case 'places':
      return getPlaceRoute(entityId);
    default:
      return null;
  }
}

export const countLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

export const memberName = ({ invitedEmail, userEmail }: CollectionMember) =>
  invitedEmail ?? userEmail ?? 'Someone';

const RANK = { owner: 0, editor: 1, viewer: 2 };

export const ROLE_LABELS = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

/** The owner, then who can change things, then who waits for an answer. */
export function sortMembers(members: readonly CollectionMember[]) {
  return [...members].sort(
    (a, b) =>
      Number(a.acceptedAt === null) - Number(b.acceptedAt === null) ||
      RANK[a.role] - RANK[b.role] ||
      memberName(a).localeCompare(memberName(b)),
  );
}
