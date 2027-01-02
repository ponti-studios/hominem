import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

export default function SuggestionsLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Suggestions',
          headerLeft: () => (
            <IconButton
              accessibilityLabel="Open menu"
              onPress={() => setSideDrawerOpen(true)}
              testID="suggestions-menu-button"
              variant="plain"
            >
              <AppIcon name="line.3.horizontal" size={22} />
            </IconButton>
          ),
        }}
      />
      <Stack.Screen name="findings" options={{ title: 'Findings' }} />
      <Stack.Screen name="[goalId]" options={{ title: 'Goal' }} />
    </Stack>
  );
}
