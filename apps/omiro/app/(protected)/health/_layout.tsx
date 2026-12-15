import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

export default function HealthLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Health',
          headerLeft: () => (
            <IconButton
              accessibilityLabel="Open menu"
              onPress={() => setSideDrawerOpen(true)}
              testID="health-menu-button"
              variant="plain"
            >
              <AppIcon name="line.3.horizontal" size={22} />
            </IconButton>
          ),
        }}
      />
      <Stack.Screen name="symptoms/index" options={{ title: 'Symptoms' }} />
      <Stack.Screen name="symptoms/[id]" options={{ title: 'Symptom' }} />
      <Stack.Screen name="appointments/index" options={{ title: 'Appointments' }} />
      <Stack.Screen name="appointments/new" options={{ title: 'Add a visit' }} />
      <Stack.Screen name="learn" options={{ title: 'Health information' }} />
      <Stack.Screen name="tools/index" options={{ title: 'Health tools' }} />
      <Stack.Screen name="tools/hospitals" options={{ title: 'Find care' }} />
      <Stack.Screen name="tools/medication" options={{ title: 'Medication supply' }} />
      <Stack.Screen name="tools/medicare" options={{ title: 'Medicare plans' }} />
      <Stack.Screen name="kitchen" options={{ title: 'Kitchen' }} />
    </Stack>
  );
}
