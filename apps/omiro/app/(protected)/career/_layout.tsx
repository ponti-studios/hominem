import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';

const minimalBack = { headerBackButtonDisplayMode: 'minimal' } as const;

export default function CareerLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="applications/index" options={{ ...minimalBack, title: 'Applications' }} />
      <Stack.Screen
        name="applications/new"
        options={{ ...minimalBack, title: 'New application' }}
      />
      <Stack.Screen name="applications/[id]/index" options={{ ...minimalBack, title: '' }} />
      <Stack.Screen name="applications/[id]/edit" options={{ ...minimalBack, title: 'Edit' }} />
      <Stack.Screen name="applications/[id]/resume" options={{ ...minimalBack, title: 'Résumé' }} />
      <Stack.Screen name="resume" options={{ ...minimalBack, title: 'Import résumé' }} />
    </Stack>
  );
}
