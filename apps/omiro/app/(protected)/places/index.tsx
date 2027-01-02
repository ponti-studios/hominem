import { useLocalSearchParams } from 'expo-router';

import { PlacesScreen } from '~/components/places/PlacesScreen';

export default function PlacesRoute() {
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  return <PlacesScreen inviteToken={invite} key={invite} />;
}
