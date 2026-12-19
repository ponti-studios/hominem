const { z } = require('zod');
const withPrivacyManifest = require('./plugins/withPrivacyManifest');
const withDistributionIdentity = require('./plugins/withDistributionIdentity');
const withSwiftPackages = require('./plugins/withSwiftPackages');
const withLocalNotificationsOnly = require('./plugins/withLocalNotificationsOnly');
const withWatchApp = require('./plugins/withWatchApp');
const withWaveformOrb = require('@thecharlesponti/waveform-react-native/app.plugin');

const appEnvironmentSchema = z.enum(['development', 'e2e', 'production']);

const EXPO_OWNER = 'pontistudios';
const EXPO_PROJECT_ID = '4dfac82b-644f-4ff3-be42-e8f941287aa1';
const APPLE_TEAM_ID = '3QHJ2KN8AL';

const NEW_RELIC_IOS_APP_VALUE_ENV = ['EXPO_PUBLIC', 'NEWRELIC', 'IOS', 'APP', 'TOKEN'].join('_');
const newRelicIosAppValue = process.env[NEW_RELIC_IOS_APP_VALUE_ENV] ?? '';

const DEV_APP_CONFIG = Object.freeze({
  bundleIdentifier: 'com.pontistudios.hakumi.dev',
  displayName: 'Omiro Dev',
  scheme: 'hakumi-dev',
  icon: './assets/icon.dev.png',
});

const PRODUCTION_APP_CONFIG = Object.freeze({
  bundleIdentifier: 'com.pontistudios.hakumi',
  displayName: 'Omiro',
  scheme: 'hakumi',
  icon: './assets/icon.png',
});

// imageWidth must match LAUNCH_MASCOT_WIDTH in components/auth/brand-layout.ts.
const SPLASH_IMAGE = './assets/images/omiro-auth-mascot.png';

// EAS_BUILD_PROFILE cannot be shadowed by local .env files, so it wins over
// APP_ENV; a conflict throws rather than guessing the app identity.
function getAppEnvironment() {
  const appEnv = process.env.APP_ENV;
  const profile = process.env.EAS_BUILD_PROFILE;

  if (profile) {
    const resolvedProfile = appEnvironmentSchema.parse(profile);
    if (appEnv && appEnv !== resolvedProfile) {
      throw new Error(
        `APP_ENV ("${appEnv}") conflicts with EAS_BUILD_PROFILE ("${resolvedProfile}"). Refusing to guess which app identity to build.`,
      );
    }
    return resolvedProfile;
  }

  if (process.env.EAS_BUILD === 'true' && !appEnv) {
    throw new Error('EAS_BUILD is set but neither EAS_BUILD_PROFILE nor APP_ENV is set.');
  }

  if (appEnv) {
    return appEnvironmentSchema.parse(appEnv);
  }

  if (process.env.CI === 'true') {
    throw new Error('APP_ENV must be set explicitly when running in CI.');
  }

  return 'development';
}

function createConfig({ config }) {
  const appEnvironment = getAppEnvironment();
  const isDevIdentity = appEnvironment === 'development' || appEnvironment === 'e2e';
  const isProduction = appEnvironment === 'production';
  const hasDevelopmentClient = appEnvironment === 'development';
  const appEnvironmentConfig = isProduction ? PRODUCTION_APP_CONFIG : DEV_APP_CONFIG;
  const plugins = [
    'expo-router',
    [
      'expo-font',
      {
        fonts: [
          './assets/fonts/Geist-Regular.otf',
          './assets/fonts/Geist-SemiBold.otf',
          './assets/fonts/Geist-Bold.otf',
          './assets/fonts/GeistMono-Regular.otf',
          './assets/fonts/GeistPixel-Circle.otf',
          './assets/fonts/GeistPixel-Grid.otf',
          './assets/fonts/GeistPixel-Line.otf',
          './assets/fonts/GeistPixel-Square.otf',
          './assets/fonts/GeistPixel-Triangle.otf',
          './assets/fonts/Fraunces-Regular.ttf',
          './assets/fonts/Fraunces-Medium.ttf',
        ],
      },
    ],
    'expo-sqlite',
    withLocalNotificationsOnly,
    'expo-notifications',
    [
      'newrelic-react-native-agent',
      { ios: { appTokenEnvName: NEW_RELIC_IOS_APP_VALUE_ENV } },
    ],
    withPrivacyManifest,
    ...(isProduction ? [withDistributionIdentity] : []),
    withSwiftPackages,
    withWatchApp,
    withWaveformOrb,
    [
      'expo-build-properties',
      {
        ios: {
          deploymentTarget: '26.5',
          infoPlist: {
            NSAppTransportSecurity: {
              NSAllowsArbitraryLoads: false,
              NSAllowsLocalNetworking: isDevIdentity,
            },
          },
        },
      },
    ],
    [
      'expo-splash-screen',
      {
        image: SPLASH_IMAGE,
        enableFullScreenImage_legacy: false,
        imageWidth: 150,
        backgroundColor: '#F6F3EC',
        resizeMode: 'contain',
        dark: { backgroundColor: '#141310' },
      },
    ],
    'expo-asset',
    'expo-audio',
    'expo-image',
    'expo-localization',
    'expo-sharing',
    [
      'expo-media-library',
      {
        photosPermission: 'Allow Omiro to save photos to your library.',
        savePhotosPermission: 'Allow Omiro to save photos to your library.',
        isAccessMediaLocationEnabled: false,
      },
    ],
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Allow Omiro to use Face ID to lock your app.',
      },
    ],
  ];

  if (hasDevelopmentClient) {
    plugins.splice(1, 0, [
      'expo-dev-client',
      {
        launchMode: 'most-recent',
        skipOnboarding: true,
        showMenuAtLaunch: false,
      },
    ]);
  }

  return {
    ...config,
    name: appEnvironmentConfig.displayName,
    slug: 'hakumi',
    version: '1.0.1',
    scheme: appEnvironmentConfig.scheme,
    owner: EXPO_OWNER,
    platforms: ['ios'],
    orientation: 'portrait',
    icon: appEnvironmentConfig.icon,
    userInterfaceStyle: 'automatic',
    assetBundlePatterns: ['assets/**/*', 'api/**/*', 'app/**/*', 'constants/**/*', 'hooks/**/*', 'navigation/**/*', 'services/**/*'],
    plugins,
    experiments: {
      tsconfigPaths: true,
    },
    ...(isProduction ? { runtimeVersion: { policy: 'fingerprint' } } : {}),
    updates: isProduction
      ? { url: `https://u.expo.dev/${EXPO_PROJECT_ID}` }
      : { enabled: false, checkAutomatically: 'NEVER', fallbackToCacheTimeout: 0 },
    ios: {
      appleTeamId: APPLE_TEAM_ID,
      icon: appEnvironmentConfig.icon,
      bundleIdentifier: appEnvironmentConfig.bundleIdentifier,
      supportsTablet: true,
      entitlements: {
        'com.apple.developer.siri': true,
        'com.apple.developer.healthkit': true,
        'com.apple.developer.healthkit.access': [],
        'com.apple.security.application-groups': ['group.io.ponti.speech'],
      },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSLocationWhenInUseUsageDescription:
          'Omiro may use your location only when you choose media that includes location details, so it can preserve context for your notes.',
        NSMicrophoneUsageDescription:
          'Allow Omiro to access your microphone to record voice notes on your device.',
        NSSpeechRecognitionUsageDescription:
          'Allow Omiro to transcribe recorded voice notes into text on your device.',
        NSCalendarsFullAccessUsageDescription:
          'Allow Omiro to read your calendar so on-device chat can answer questions about your schedule.',
        NSHealthShareUsageDescription:
          'Allow Omiro to read your weight and workouts from Apple Health so they appear with your other health records. Omiro never writes to Health.',
        NSHealthUpdateUsageDescription:
          'Allow Omiro to save health data you explicitly choose to add, such as a weight entry or workout. Omiro only writes to Health when you choose to save it.',
        NSRemindersFullAccessUsageDescription:
          'Allow Omiro to read and write your reminders so tasks stay in sync with Apple Reminders.',
        LSApplicationQueriesSchemes: ['x-apple-reminderkit', 'x-apple-reminder'],
        UIApplicationShortcutItems: [
          {
            UIApplicationShortcutItemType: 'omiro.new-chat',
            UIApplicationShortcutItemTitle: 'New Chat',
            UIApplicationShortcutItemIconSymbolName: 'bubble.left',
          },
          {
            UIApplicationShortcutItemType: 'omiro.new-note',
            UIApplicationShortcutItemTitle: 'New Note',
            UIApplicationShortcutItemIconSymbolName: 'note.text',
          },
          {
            UIApplicationShortcutItemType: 'omiro.new-task',
            UIApplicationShortcutItemTitle: 'New Task',
            UIApplicationShortcutItemIconSymbolName: 'checkmark.circle',
          },
        ],
      },
    },
    extra: {
      appEnvironment,
      appScheme: appEnvironmentConfig.scheme,
      isDevClient: hasDevelopmentClient,
      newRelicIosAppValue,
      eas: {
        projectId: EXPO_PROJECT_ID,
        build: {
          experimental: {
            ios: {
              appExtensions: [
                {
                  targetName: 'OmiroWatch',
                  bundleIdentifier: `${appEnvironmentConfig.bundleIdentifier}.watchkitapp`,
                  parentBundleIdentifier: appEnvironmentConfig.bundleIdentifier,
                },
              ],
            },
          },
        },
      },
    },
  };
}

module.exports = Object.assign(createConfig, { getAppEnvironment });
