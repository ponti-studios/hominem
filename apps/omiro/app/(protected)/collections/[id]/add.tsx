import { useLocalSearchParams } from 'expo-router';

import { AddItemsScreen } from '~/components/collections/AddItemsScreen';

export default function AddItemsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AddItemsScreen id={id} />;
}
