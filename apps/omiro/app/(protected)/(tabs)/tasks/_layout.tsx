import { Stack } from 'expo-router';

import { rootScreenOptions, useNativeHeaderOptions } from '~/components/navigation/native-header';

export default function TasksStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ ...rootScreenOptions, title: 'Tasks' }} />
      <Stack.Screen name="place" options={{ title: 'Place' }} />
    </Stack>
  );
}
