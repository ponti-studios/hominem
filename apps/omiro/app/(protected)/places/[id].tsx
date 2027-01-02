import { useLocalSearchParams } from 'expo-router';

import { PlacesScreen } from '~/components/places/PlacesScreen';

export default function PlaceRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PlacesScreen initialPlaceId={id} />;
}
