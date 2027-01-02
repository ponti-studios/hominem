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
        name="index"
        options={{
          title: 'Finance',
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
        name="accounts/index"
        options={{ title: 'Accounts', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="accounts/[id]"
        options={{ title: 'Account', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="analytics/index"
        options={{ title: 'Analytics', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="analytics/[month]"
        options={{ title: 'Month', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="runway"
        options={{ title: 'Runway', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="budgets"
        options={{ title: 'Budgets', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="planner/index"
        options={{ title: 'Planner', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="planner/item"
        options={{ presentation: 'formSheet', sheetGrabberVisible: true, title: 'Planned' }}
      />
      <Stack.Screen name="accounts/new" options={{ title: 'New account', presentation: 'modal' }} />
      <Stack.Screen
        name="transactions/index"
        options={{ title: 'Transactions', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="transactions/[id]"
        options={{ title: 'Transaction', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="transactions/new"
        options={{ title: 'New transaction', presentation: 'modal' }}
      />
      <Stack.Screen
        name="transactions/transfers"
        options={{ title: 'Transfers', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen
        name="categories/index"
        options={{ title: 'Categories', headerBackButtonDisplayMode: 'minimal' }}
      />
    </Stack>
  );
}
