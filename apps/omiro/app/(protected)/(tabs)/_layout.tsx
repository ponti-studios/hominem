import { Tabs } from 'expo-router';

import { useAppTheme } from '~/components/theme';

// The lists and Tasks. There is no tab bar: the side drawer, which wraps the whole app, moves
// between screens, and each tab owns a native stack in its own folder.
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
