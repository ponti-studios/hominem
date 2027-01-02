import { useLocalSearchParams } from 'expo-router';

import { AddToCollectionScreen } from '~/components/collections/AddToCollectionScreen';

export default function AddToCollectionRoute() {
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  return <AddToCollectionScreen noteId={noteId} />;
}
