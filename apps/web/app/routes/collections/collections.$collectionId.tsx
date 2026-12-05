import { CollectionDetailPage } from '~/components/collections/collection-detail-page';

import type { Route } from './+types/collections.$collectionId';

export const meta = () => [{ title: 'Collection' }];

export default function CollectionDetailRoute({ params }: Route.ComponentProps) {
  return <CollectionDetailPage collectionId={params.collectionId} />;
}
