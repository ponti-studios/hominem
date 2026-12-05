import { Tabs } from 'expo-router';

import { AppDock } from '~/components/navigation/app-dock';
import { SideDrawer } from '~/components/navigation/side-drawer';
import { useAppTheme } from '~/components/theme';

// The app's one navigation shell: web's floating dock as the tab bar. Each tab
// owns a native stack in its own folder.
export default function TabsLayout() {
  const { background } = useAppTheme().colors;
  return (
    <SideDrawer>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: background } }}
        tabBar={(props) => <AppDock {...props} />}
      >
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="notes" />
        <Tabs.Screen name="tasks" />
      </Tabs>
    </SideDrawer>
  );
}
