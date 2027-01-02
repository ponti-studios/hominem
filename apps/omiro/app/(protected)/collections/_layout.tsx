import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';

export default function CollectionsLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Collections',
          headerLeft: () => <NativeMenuButton testID="collections-menu-button" />,
        }}
      />
      <Stack.Screen name="[id]/index" options={{ title: '' }} />
      <Stack.Screen name="[id]/add" options={{ title: 'Add items' }} />
      <Stack.Screen name="[id]/details" options={{ title: 'Details' }} />
    </Stack>
  );
}
