import { CollectionsPage } from '~/components/collections/collections-page';

export const meta = () => [{ title: 'Collections' }];

export default function CollectionsRoute() {
  return <CollectionsPage view="all" />;
}
