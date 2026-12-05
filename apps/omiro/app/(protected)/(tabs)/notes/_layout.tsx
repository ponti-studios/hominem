import { Stack } from 'expo-router';

import { rootScreenOptions, useNativeHeaderOptions } from '~/components/navigation/native-header';

export default function NotesStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ ...rootScreenOptions, title: 'Notes' }} />
    </Stack>
  );
}
