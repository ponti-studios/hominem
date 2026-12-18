import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import { FeatureErrorBoundary } from '~/components/error-boundary/FeatureErrorBoundary';
import { useNativeHeaderOptions } from '~/components/navigation/native-header';
import { SideDrawer } from '~/components/navigation/side-drawer';
import { ProtectedRouteFallback } from '~/components/protected/protected-route-fallback';
import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { APP_NAME } from '~/constants';
import { useAppLock } from '~/hooks/use-app-lock';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { ApiProvider } from '~/services/api/api-provider';
import { useAuth } from '~/services/auth/auth-provider';
import { OutboxProvider } from '~/services/outbox/expo/outbox-provider';
import queryClient from '~/services/query-client';
import { useSystemLinks } from '~/services/system/system-links';
import { TaskSyncProvider } from '~/services/tasks/TaskSyncProvider';
import { WatchBridgeProvider } from '~/services/watch/watch-bridge-provider';
import t from '~/translations';

const clearSheetContent = { backgroundColor: 'transparent' };

const springAnimationConfig = {
  damping: 18,
  mass: 0.8,
  stiffness: 200,
  overshootClamping: false,
};

function ProtectedShell() {
  const { background } = useAppTheme().colors;
  const headerOptions = useNativeHeaderOptions();
  const styles = useStyles((theme) => ({
    bootstrapContainer: { flex: 1 },
    lockScreen: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      flex: 1,
      gap: 16,
      justifyContent: 'center',
    },
    appTitle: { ...theme.textVariants.title1, color: theme.colors.foreground },
    lockMessage: { ...theme.textVariants.body, color: theme.colors.mutedForeground },
    unlockButtonContainer: { minWidth: 160 },
    container: { flex: 1 },
    stackContainer: { flex: 1 },
  }));
  const { isPending, isSignedIn } = useAuth();
  const { isUnlocked, authenticate } = useAppLock();
  const prefersReducedMotion = useReducedMotion();

  const screenOptions = useMemo(
    () =>
      prefersReducedMotion
        ? {
            animation: 'fade' as const,
            gestureEnabled: true,
            gestureDirection: 'horizontal' as const,
          }
        : {
            animation: 'default' as const,
            animationEnabled: true,
            transitionSpec: {
              open: { animation: 'spring', config: springAnimationConfig },
              close: { animation: 'spring', config: springAnimationConfig },
            },
            gestureEnabled: true,
            gestureDirection: 'horizontal' as const,
          },
    [prefersReducedMotion],
  );

  if (isPending) {
    return <ProtectedRouteFallback />;
  }

  if (!isSignedIn) {
    return <View testID="protected-bootstrap" style={styles.bootstrapContainer} />;
  }

  if (!isUnlocked) {
    return (
      <View style={styles.lockScreen}>
        <AppIcon name="lock.fill" size={34} />
        <Text style={styles.appTitle}>{APP_NAME}</Text>
        <Text style={styles.lockMessage}>{t.auth.unlockMessage}</Text>
        <View style={styles.unlockButtonContainer}>
          <Button
            label={t.auth.unlockButton}
            onPress={() => {
              void authenticate();
            }}
            variant="secondary"
          />
        </View>
      </View>
    );
  }

  return (
    <FeatureErrorBoundary featureName="Protected">
      <OutboxProvider>
        <ApiProvider queryClient={queryClient}>
          <TaskSyncProvider>
            <SystemLinks />
            <WatchBridgeProvider />
            <View style={styles.container}>
              <SideDrawer>
                <View style={styles.stackContainer}>
                  <Stack
                    screenOptions={{ ...screenOptions, ...headerOptions, headerLargeTitle: false }}
                  >
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="index" options={{ headerShown: false }} />
                    <Stack.Screen
                      name="new-chat"
                      options={{ headerShown: false, gestureEnabled: false }}
                    />
                    <Stack.Screen
                      name="chats"
                      options={{ headerShown: false, gestureEnabled: false }}
                    />
                    <Stack.Screen
                      name="notes"
                      options={{ headerShown: false, gestureEnabled: false }}
                    />
                    <Stack.Screen
                      name="health"
                      options={{ headerShown: false, gestureEnabled: false }}
                    />
                    <Stack.Screen
                      name="time/[source]/[id]"
                      options={{
                        contentStyle: { backgroundColor: background },
                        presentation: 'formSheet',
                        sheetGrabberVisible: true,
                        // Single full-height detent: multiple detents race react-native-screens'
                        // ScrollView frame correction and can permanently blank the sheet.
                        title: 'Time block',
                      }}
                    />
                    <Stack.Screen
                      name="settings/index"
                      options={{
                        presentation: 'formSheet',
                        sheetGrabberVisible: true,
                        title: 'Settings',
                      }}
                    />
                    <Stack.Screen
                      name="enhance-sheet"
                      options={{
                        contentStyle: clearSheetContent,
                        headerShown: false,
                        presentation: 'formSheet',
                        sheetAllowedDetents: 'fitToContents',
                        sheetGrabberVisible: true,
                      }}
                    />
                  </Stack>
                </View>
              </SideDrawer>
            </View>
          </TaskSyncProvider>
        </ApiProvider>
      </OutboxProvider>
    </FeatureErrorBoundary>
  );
}

// Mounted after unlock so system links cannot open content behind the app lock.
function SystemLinks() {
  useSystemLinks();
  return null;
}

export default ProtectedShell;
