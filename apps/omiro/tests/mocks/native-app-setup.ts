import { vi } from 'vitest';

const router = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
const route = vi.hoisted((): { params: Record<string, string> } => ({ params: {} }));

export { route, router };

// Registered when this file is imported, for the screens the test then imports itself.
vi.mock('expo-router', async () => ({
  Stack: { Screen: (await import('./native-app')).StackScreenMock },
  useLocalSearchParams: () => route.params,
  useRouter: () => router,
}));
vi.mock('react-native', async () => (await import('./native-app')).reactNativeMock);
vi.mock('@shopify/flash-list', async () => (await import('./native-app')).flashListMock);
vi.mock('@ponti-studios/ui/native', async () => (await import('./native')).nativeListModuleMock);
vi.mock('@expo/ui/community/datetime-picker', async () => ({
  default: (await import('./native-app')).DatePickerMock,
}));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: {},
  notificationAsync: vi.fn(),
  selectionAsync: vi.fn(),
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ currencyCode: 'GBP' }] }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));
vi.mock('~/components/theme', async () => ({
  ...(await import('./theme')).themeModuleMock,
  hairline: 1,
}));
vi.mock('~/components/ui/EmptyState', async () => (await import('./native-app')).emptyStateMock);
vi.mock(
  '~/components/ui/fade-scroll-row',
  async () => (await import('./native-app')).scrollRowMock,
);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/text-field', async () => (await import('./native-app')).textFieldMock);
