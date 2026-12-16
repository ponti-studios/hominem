import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';

export default function TasksStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Tasks',
          headerTransparent: false,
          headerLeft: () => <NativeMenuButton testID="menu-button" />,
        }}
      />
      <Stack.Screen name="place" options={{ title: 'Place' }} />
    </Stack>
  );
}
