import { BottomSheetModalProvider } from '@expo/ui/community/bottom-sheet';
import { logger } from '@hominem/telemetry';
import { NativeThemeProvider } from '@ponti-studios/ui/native';
import { ThemeProvider as RestyleThemeProvider } from '@shopify/restyle';
import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import {
  SplashScreen,
  Stack,
  ThemeProvider,
  usePathname,
  useRouter,
  useSegments,
} from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { LogBox, Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context';

import { preloadMarkdown } from '~/components/chat/chat-markdown-loader';
import { logError } from '~/components/error-boundary/log-error';
import { RootErrorBoundary } from '~/components/error-boundary/RootErrorBoundary';
import { LaunchOverlay } from '~/components/launch/LaunchOverlay';
import { getNavigationTheme } from '~/components/navigation/navigation-theme';
import { darkTheme, lightTheme, useAppTheme } from '~/components/theme';
import { E2E_TESTING } from '~/constants';
import { useScreenCapture } from '~/hooks/use-screen-capture';
import { AuthProvider, useAuth } from '~/services/auth/auth-provider';
import { useSignInHold } from '~/services/auth/sign-in-hold';
import { useSpeechHeardReporter } from '~/services/chat/use-speech-heard-reporter';
import { resolveAuthRedirect } from '~/services/navigation/auth-route-guard';
import { consumeRestoreAttempt, consumeResumeTarget } from '~/services/navigation/launch-state';
import { getContentRoute } from '~/services/navigation/routes';
import { identifyUser, trackEvent } from '~/services/observability';
import queryClient from '~/services/query-client';
import { mobilePersistOptions, refreshRestoredChats } from '~/services/query-persistence';
import { recordActiveDay } from '~/services/review-prompt/review-prompt';
import { applyAppearance } from '~/services/system/appearance';

SplashScreen.preventAutoHideAsync();
applyAppearance();
if (E2E_TESTING) {
  LogBox.ignoreAllLogs();
}

function InnerRootLayout() {
  const theme = useAppTheme();
  const containerStyle = useMemo(
    () => ({ flex: 1 as const, backgroundColor: theme.colors.background }),
    [theme],
  );
  const router = useRouter();
  const pathname = usePathname();
  const segments: string[] = useSegments();
  const segmentKey = segments.join('/');
  const { isPending, isSignedIn, isSigningOut, currentUser, resetAuthForE2E, signOut } = useAuth();
  const isRestoring = useIsRestoring();
  useSpeechHeardReporter();
  const lastRedirectSignatureRef = React.useRef<string | null>(null);
  const isHoldingSignIn = useSignInHold();
  const hasHiddenSplashRef = useRef(false);
  const hideSplash = useCallback(() => {
    if (hasHiddenSplashRef.current) {
      return;
    }
    hasHiddenSplashRef.current = true;
    SplashScreen.hideAsync().catch((error) =>
      logger.warn('[RootLayout] hideAsync failed', { error }),
    );
  }, []);
  const isSettled = !isPending && !isRestoring;

  useEffect(() => {
    const timeout = setTimeout(hideSplash, 3000);
    return () => clearTimeout(timeout);
  }, [hideSplash]);

  useEffect(() => {
    preloadMarkdown();
  }, []);

  useEffect(() => {
    if (E2E_TESTING && isSettled) {
      hideSplash();
    }
  }, [hideSplash, isSettled]);

  useEffect(() => {
    if (isSignedIn && currentUser?.id) {
      identifyUser(currentUser.id);
    } else if (!isPending && !isSignedIn) {
      identifyUser(null);
    }
  }, [currentUser, isPending, isSignedIn]);

  // The route's pattern (`chats/[id]`), so no record's id is sent.
  const screen = segments.join('/') || 'index';
  useEffect(() => {
    trackEvent('screen_viewed', { screen });
  }, [screen]);

  useEffect(() => {
    const target = resolveAuthRedirect({
      isPending: isPending || isRestoring,
      isSignedIn,
      isSigningOut,
      isHoldingSignIn,
      segments,
    });
    if (!target) {
      lastRedirectSignatureRef.current = null;
      return;
    }

    const redirectSignature = `${segmentKey}->${target}`;
    if (lastRedirectSignatureRef.current === redirectSignature) {
      return;
    }

    lastRedirectSignatureRef.current = redirectSignature;
    router.replace(target);
  }, [
    isHoldingSignIn,
    isPending,
    isRestoring,
    isSignedIn,
    isSigningOut,
    router,
    segmentKey,
    segments,
  ]);

  useEffect(() => {
    if (isPending || isRestoring || !isSignedIn || !currentUser?.id) {
      return;
    }

    if (!consumeRestoreAttempt()) {
      return;
    }

    const resumeTarget = consumeResumeTarget();
    if (!resumeTarget) {
      return;
    }

    const target = getContentRoute(resumeTarget.kind, resumeTarget.id);
    if (pathname !== target) {
      router.push(target);
    }
  }, [currentUser?.id, isPending, isRestoring, isSignedIn, pathname, router]);

  return (
    <RootErrorBoundary
      onError={(error, errorInfo) => logError(error, errorInfo, { route: segments.join('/') })}
    >
      <SafeAreaView style={containerStyle} edges={['left', 'right']}>
        <Stack screenOptions={{ contentStyle: { backgroundColor: 'transparent' } }}>
          <Stack.Screen name="(protected)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack>
      </SafeAreaView>
      {E2E_TESTING ? null : (
        <LaunchOverlay
          destination={isSignedIn ? 'app' : 'login'}
          onShown={hideSplash}
          settled={isSettled}
        />
      )}
      {E2E_TESTING ? (
        <>
          {isPending ? <View testID="auth-state-booting" style={styles.e2eIndicator} /> : null}
          {!isPending && !isSignedIn && !isSigningOut ? (
            <View testID="auth-state-signed-out" style={styles.e2eIndicator} />
          ) : null}
          {isSignedIn || isSigningOut ? (
            <View testID="auth-state-signed-in" style={styles.e2eIndicator} />
          ) : null}
          <Pressable
            testID="auth-e2e-reset"
            style={styles.e2eAction}
            onPress={() => {
              void resetAuthForE2E();
            }}
          />
          <Pressable
            testID="auth-e2e-sign-out"
            style={styles.e2eActionAlt}
            onPress={() => {
              void signOut();
            }}
          />
        </>
      ) : null}
    </RootErrorBoundary>
  );
}

function RootLayout() {
  useScreenCapture();

  const colorScheme = useColorScheme();
  const restyleTheme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const navigationTheme = getNavigationTheme(colorScheme === 'dark', restyleTheme.colors);

  useEffect(() => {
    if (E2E_TESTING) {
      return;
    }

    trackEvent('app_health_check', { source: 'root_layout' });
    void recordActiveDay();
  }, []);

  const nativeColorPreference =
    colorScheme === 'dark' ? 'dark' : colorScheme === 'light' ? 'light' : 'system';

  const content = (
    <RestyleThemeProvider theme={restyleTheme}>
      <NativeThemeProvider colorPreference={nativeColorPreference}>
        <ThemeProvider value={navigationTheme}>
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={mobilePersistOptions}
            onSuccess={() => refreshRestoredChats(queryClient)}
          >
            <SafeAreaProvider initialMetrics={initialWindowMetrics}>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider>
                  <AuthProvider>
                    <BottomSheetModalProvider>
                      <InnerRootLayout />
                    </BottomSheetModalProvider>
                  </AuthProvider>
                </KeyboardProvider>
              </GestureHandlerRootView>
            </SafeAreaProvider>
          </PersistQueryClientProvider>
        </ThemeProvider>
      </NativeThemeProvider>
    </RestyleThemeProvider>
  );

  return content;
}

export default RootLayout;

const styles = StyleSheet.create({
  e2eIndicator: { position: 'absolute', top: 8, left: 8, width: 2, height: 2, opacity: 0.02 },
  e2eAction: { position: 'absolute', top: 8, right: 8, width: 16, height: 16, opacity: 0.02 },
  e2eActionAlt: { position: 'absolute', top: 24, right: 8, width: 16, height: 16, opacity: 0.02 },
});
