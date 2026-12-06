import { NativeDock, NativeThemeProvider } from '@ponti-studios/ui/native';
import { router } from 'expo-router';
import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DOCK_ITEM_SIZE, getDockMetrics } from '~/components/navigation/dock-metrics';
import { useAppTheme, useColorMode } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { SETTINGS_ROUTE } from '~/services/navigation/routes';

type DockTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS = [
  { name: 'chat', label: 'Chat', icon: 'bubble.left' },
  { name: 'notes', label: 'Notes', icon: 'note.text' },
  { name: 'tasks', label: 'Tasks', icon: 'checkmark.circle' },
] as const;

// Web's floating dock as the tab bar: the same three destinations, icons only,
// with the account at the end.
export function AppDock({ state, navigateToTab }: DockTabBarProps) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const insets = useSafeAreaInsets();
  const colorMode = useColorMode();
  const { height, bottomInset } = getDockMetrics(insets.bottom);
  const activeName = state.routes[state.index]?.name;

  return (
    // Laid over the screens with nothing behind it, so content scrolls under the dock.
    // Tab screens pad themselves by the dock's height (see getDockMetrics).
    <View
      pointerEvents="box-none"
      style={{ bottom: 0, height, left: 0, position: 'absolute', right: 0 }}
    >
      <NativeThemeProvider colorPreference={colorMode}>
        <NativeDock
          account={
            <Pressable
              accessibilityLabel="Settings"
              accessibilityRole="button"
              onPress={() => router.push(SETTINGS_ROUTE)}
              style={{
                alignItems: 'center',
                height: DOCK_ITEM_SIZE,
                justifyContent: 'center',
                width: DOCK_ITEM_SIZE,
              }}
              testID="settings-button"
            >
              <AppIcon name="person.crop.circle" size={24} tintColor={foreground} />
            </Pressable>
          }
          bottomInset={bottomInset}
          items={TABS.map((tab) => ({
            key: tab.name,
            label: tab.label,
            active: tab.name === activeName,
            icon: (
              <AppIcon
                name={tab.icon}
                size={22}
                tintColor={tab.name === activeName ? foreground : mutedForeground}
              />
            ),
          }))}
          onSelect={(name) => {
            const route = state.routes.find((candidate) => candidate.name === name);
            if (route) {
              navigateToTab(route.key);
            }
          }}
        />
      </NativeThemeProvider>
    </View>
  );
}
