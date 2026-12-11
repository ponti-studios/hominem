import { Tabs } from 'expo-router';

import { SideDrawer } from '~/components/navigation/side-drawer';
import { useAppTheme } from '~/components/theme';

// The app's one navigation shell. There is no tab bar: the side drawer moves
// between the tabs, and each tab owns a native stack in its own folder.
export default function TabsLayout() {
  const { background } = useAppTheme().colors;
  return (
    <SideDrawer>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: background } }}
        tabBar={() => null}
      >
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="notes" />
        <Tabs.Screen name="tasks" />
      </Tabs>
    </SideDrawer>
  );
}
