import { Stack, useRouter } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { HeaderAction } from '~/components/ui/screen-kit';
import { ALL_TASKS_ROUTE } from '~/services/navigation/routes';

export default function TasksStackLayout() {
  const router = useRouter();
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Tasks',
          headerTransparent: false,
          headerLeft: () => <NativeMenuButton testID="menu-button" />,
          headerRight: () => (
            <HeaderAction
              icon="list.bullet"
              label="All tasks"
              onPress={() => router.push(ALL_TASKS_ROUTE)}
              testID="tasks-all"
            />
          ),
        }}
      />
      <Stack.Screen
        name="all"
        options={{ title: 'All tasks', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen name="place" options={{ title: 'Place' }} />
    </Stack>
  );
}
