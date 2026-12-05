import { CollectionsPage } from '~/components/collections/collections-page';

export const meta = () => [{ title: 'Shared collections' }];

export default function SharedCollectionsRoute() {
  return <CollectionsPage view="shared" />;
}
