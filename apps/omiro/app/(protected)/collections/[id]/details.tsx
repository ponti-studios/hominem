import { useLocalSearchParams } from 'expo-router';

import { CollectionDetailsScreen } from '~/components/collections/CollectionDetailsScreen';

export default function CollectionDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CollectionDetailsScreen id={id} />;
}
