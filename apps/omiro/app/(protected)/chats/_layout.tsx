import { Stack } from 'expo-router';

import { useNativeHeaderOptions } from '~/components/navigation/native-header';

export default function ChatsStackLayout() {
  const headerOptions = useNativeHeaderOptions();
  return (
    <Stack screenOptions={{ ...headerOptions, headerShown: false }}>
      {/* The header is solid, so the message list is laid out below it. A transparent header
          would need a top content inset, which the native scrollToEnd ignores. */}
      <Stack.Screen
        dangerouslySingular
        name="[id]"
        options={{ headerShown: true, headerTransparent: false }}
      />
    </Stack>
  );
}
