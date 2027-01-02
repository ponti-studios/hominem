import { Stack } from 'expo-router';

import { rootScreenOptions } from '~/components/navigation/native-header';

export default function PlacesLayout() {
  return <Stack screenOptions={rootScreenOptions} />;
}
