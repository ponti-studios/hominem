import { router, type Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { SETTINGS_ROUTE } from '~/services/navigation/routes';

import { DOCK_BAR_HEIGHT, DOCK_ITEM_SIZE } from './dock-metrics';

type DockTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS = [
  { name: 'chat', label: 'Chat', icon: 'bubble.left' },
  { name: 'notes', label: 'Notes', icon: 'note.text' },
  { name: 'tasks', label: 'Tasks', icon: 'checkmark.circle' },
] as const;

// One Thing dock: a flush bottom bar (64pt, safe-area inset under it) instead
// of the kit's floating pill. Same destinations, icons only, account last;
// the active tab is ink with a primary dot. Content scrolls under the bar's
// hairline edge — see getDockMetrics for the height screens reserve.
export function AppDock({ state, navigateToTab }: DockTabBarProps) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const insets = useSafeAreaInsets();
  const activeName = state.routes[state.index]?.name;
  const styles = useStyles((theme) => ({
    wrap: {
      backgroundColor: theme.colors.background,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      bottom: 0,
      left: 0,
      paddingBottom: insets.bottom,
      position: 'absolute',
      right: 0,
    },
    bar: {
      alignItems: 'center',
      flexDirection: 'row',
      height: DOCK_BAR_HEIGHT,
      justifyContent: 'space-around',
      paddingHorizontal: theme.spacing.xl,
    },
    item: {
      alignItems: 'center',
      height: DOCK_ITEM_SIZE,
      justifyContent: 'center',
      position: 'relative',
      width: DOCK_ITEM_SIZE,
    },
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: theme.borderRadii.pill,
      bottom: 1,
      height: 5,
      position: 'absolute',
      width: 5,
    },
  }));

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View accessibilityLabel="Main navigation" accessibilityRole="tablist" style={styles.bar}>
        {TABS.map((tab) => {
          const active = tab.name === activeName;
          return (
            <PressableScale
              accessibilityLabel={tab.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              key={tab.name}
              onPress={() => {
                const route = state.routes.find((candidate) => candidate.name === tab.name);
                if (route) {
                  navigateToTab(route.key);
                }
              }}
              style={styles.item}
              testID={`dock-tab-${tab.name}`}
            >
              <AppIcon
                name={tab.icon}
                size={22}
                tintColor={active ? foreground : mutedForeground}
              />
              {active ? <View style={styles.dot} /> : null}
            </PressableScale>
          );
        })}
        <PressableScale
          accessibilityLabel="Settings"
          accessibilityRole="button"
          onPress={() => router.push(SETTINGS_ROUTE)}
          style={styles.item}
          testID="settings-button"
        >
          <AppIcon name="person.crop.circle" size={22} tintColor={foreground} />
        </PressableScale>
      </View>
    </View>
  );
}
