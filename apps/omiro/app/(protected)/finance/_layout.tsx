import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

export default function FinanceLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen
        name="accounts/index"
        options={{
          title: 'Accounts',
          headerLeft: () => (
            <IconButton
              accessibilityLabel="Open menu"
              onPress={() => setSideDrawerOpen(true)}
              testID="finance-menu-button"
              variant="plain"
            >
              <AppIcon name="line.3.horizontal" size={22} />
            </IconButton>
          ),
        }}
      />
      <Stack.Screen
        name="accounts/[id]"
        options={{ title: 'Account', headerBackButtonDisplayMode: 'minimal' }}
      />
    </Stack>
  );
}
