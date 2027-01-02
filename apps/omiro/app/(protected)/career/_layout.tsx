import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

export default function CareerLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Career',
          headerLeft: () => (
            <IconButton
              accessibilityLabel="Open menu"
              onPress={() => setSideDrawerOpen(true)}
              testID="career-menu-button"
              variant="plain"
            >
              <AppIcon name="line.3.horizontal" size={22} />
            </IconButton>
          ),
        }}
      />
      <Stack.Screen name="profile/index" options={{ title: 'Profile' }} />
      <Stack.Screen name="profile/about" options={{ title: 'Bio' }} />
      <Stack.Screen name="profile/education" options={{ title: 'Education' }} />
      <Stack.Screen name="profile/certification" options={{ title: 'Certification' }} />
      <Stack.Screen name="work/index" options={{ title: 'Work' }} />
      <Stack.Screen name="work/[id]" options={{ title: 'Role' }} />
      <Stack.Screen name="work/edit" options={{ title: 'Role' }} />
      <Stack.Screen name="projects/index" options={{ title: 'Projects' }} />
      <Stack.Screen name="projects/[id]" options={{ title: 'Project' }} />
      <Stack.Screen name="projects/edit" options={{ title: 'Project' }} />
      <Stack.Screen name="skills/index" options={{ title: 'Skills' }} />
      <Stack.Screen name="skills/edit" options={{ title: 'Skill' }} />
      <Stack.Screen name="testimonials/index" options={{ title: 'Testimonials' }} />
      <Stack.Screen name="testimonials/edit" options={{ title: 'Testimonial' }} />
      <Stack.Screen name="applications/index" options={{ title: 'Applications' }} />
      <Stack.Screen name="applications/new" options={{ title: 'New application' }} />
      <Stack.Screen name="applications/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="applications/[id]/edit" options={{ title: 'Edit' }} />
      <Stack.Screen name="applications/[id]/resume" options={{ title: 'Résumé' }} />
      <Stack.Screen name="resume" options={{ title: 'Import résumé' }} />
    </Stack>
  );
}
