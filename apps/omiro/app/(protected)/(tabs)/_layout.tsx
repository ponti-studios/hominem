import { Tabs } from 'expo-router';

import { useAppTheme } from '~/components/theme';

export default function TabsLayout() {
  const { background } = useAppTheme().colors;
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: background } }}
      tabBar={() => null}
    >
      <Tabs.Screen name="chat" />
      <Tabs.Screen name="notes" />
      <Tabs.Screen name="tasks" />
    </Tabs>
  );
}
