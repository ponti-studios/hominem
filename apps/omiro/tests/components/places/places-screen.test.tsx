// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapFocus, MapPin } from '~/modules/omiro-maps';
import type { AppleMapPlace } from '~/services/location/apple-maps';

import { boroughMarket } from '../../fixtures/places';
import { API, get, placesHandlers, requests, server } from '../../mocks/places-api';

interface MapProps {
  focus: MapFocus | null;
  onSelectPin: (event: { nativeEvent: { id: string } }) => void;
  onSelectPlace: (event: { nativeEvent: { place: AppleMapPlace } }) => void;
  onUserLocation: (event: { nativeEvent: Record<string, unknown> }) => void;
  pins: MapPin[];
}

let mapProps: MapProps | null = null;

const mocks = vi.hoisted(() => ({
  alert: vi.fn(),
  focused: true,
  openURL: vi.fn(),
  prompt: vi.fn(),
  push: vi.fn(),
  searchNear: vi.fn(),
  sheetVisible: { current: false },
}));

vi.mock('expo-router', () => ({
  useIsFocused: () => mocks.focused,
  useRouter: () => ({ back: vi.fn(), push: mocks.push }),
}));
vi.mock('expo-linking', () => ({ openSettings: vi.fn(), openURL: mocks.openURL }));
vi.mock('expo-localization', () => ({ getLocales: () => [{ measurementSystem: 'metric' }] }));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: {},
  notificationAsync: vi.fn(),
  selectionAsync: vi.fn(),
}));
vi.mock('expo-image', () => ({ Image: () => <div data-testid="place-photo" /> }));
vi.mock('@expo/ui/community/datetime-picker', () => ({ default: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));
vi.mock(
  '@ponti-studios/ui/native',
  async () => (await import('../../mocks/native')).nativeListModuleMock,
);
vi.mock('react-native', () => {
  const Box = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  );
  return {
    ActivityIndicator: () => <div data-testid="spinner" />,
    Alert: { alert: mocks.alert, prompt: mocks.prompt },
    Keyboard: { dismiss: vi.fn() },
    Pressable: ({
      children,
      onPress,
      testID,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      testID?: string;
    }) => (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    ScrollView: Box,
    StyleSheet: { absoluteFill: {} },
    Text: Box,
    View: Box,
  };
});
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/fade-scroll-row', () => ({
  FadeScrollRow: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('~/components/ui/text-field', () => ({
  TextField: ({
    onChangeText,
    testID,
    value,
  }: {
    onChangeText: (value: string) => void;
    testID: string;
    value: string;
  }) => (
    <input
      data-testid={testID}
      onChange={(event) => onChangeText(event.target.value)}
      value={value}
    />
  ),
}));
vi.mock('~/components/ui/button', async () => (await import('../../mocks/pressables')).buttonMock);
vi.mock('~/components/ui/chip', async () => (await import('../../mocks/pressables')).chipMock);
vi.mock(
  '~/components/ui/icon-button',
  async () => (await import('../../mocks/pressables')).iconButtonMock,
);
vi.mock(
  '~/components/ui/pressable-scale',
  async () => (await import('../../mocks/pressables')).pressableScaleMock,
);
vi.mock('~/components/places/PlacesSheet', () => ({
  PlacesSheet: ({ children, visible }: { children: React.ReactNode; visible: boolean }) => {
    mocks.sheetVisible.current = visible;
    return <div>{children}</div>;
  },
  useSheetInset: () => 300,
}));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ currentUser: { id: 'user-1' } }),
}));
vi.mock('~/modules/omiro-maps', () => ({
  default: { searchNear: mocks.searchNear },
  LookAround: () => null,
  PlacesMap: (props: MapProps) => {
    mapProps = props;
    return null;
  },
}));
const { PlacesScreen } = await import('~/components/places/PlacesScreen');

const appleCafe: AppleMapPlace = {
  address: '2 Park St, London',
  category: 'MKPOICategoryCafe',
  id: 'cafe',
  latitude: 51.5052,
  longitude: -0.0915,
  subtitle: '',
  title: 'Monmouth Coffee',
};
const map = () => {
  if (!mapProps) {
    throw new Error('The map is not rendered');
  }
  return mapProps;
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

beforeEach(() => {
  requests.length = 0;
  server.use(...placesHandlers);
  mocks.focused = true;
  mocks.openURL.mockResolvedValue(true);
  mocks.searchNear.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});

afterAll(() => server.close());

function renderScreen(initialPlaceId?: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        <PlacesScreen initialPlaceId={initialPlaceId} />
      </HonoProvider>
    </QueryClientProvider>,
  );
}

const sent = (call: string) =>
  waitFor(() => {
    const request = requests.find((candidate) => candidate.call === call);
    expect(request).toBeDefined();
    return request?.body;
  });

describe('PlacesScreen', () => {
  it('pins saved places and opens the same card from a row or a pin', async () => {
    renderScreen();
    fireEvent.click(await screen.findByTestId('place-row-place-1'));
    expect(screen.getByTestId('place-name').textContent).toBe('Borough Market');
    expect(map().pins).toMatchObject([{ id: 'place-1', saved: true }]);
    expect(map().focus?.key).toBe('place:place-1');

    fireEvent.click(screen.getByTestId('place-close'));
    expect(screen.queryByTestId('place-card')).toBeNull();
    expect(map().focus?.key).toBe('place:place-1');

    act(() => map().onSelectPin({ nativeEvent: { id: 'place-1' } }));
    expect(screen.getByTestId('place-card')).toBeTruthy();
  });

  it('filters by list, with no editing of places others saved', async () => {
    renderScreen();
    fireEvent.click(await screen.findByTestId('places-list-list-1'));
    expect(map().pins.map((pin) => pin.title)).toEqual(['Roscioli']);
    fireEvent.click(screen.getByTestId('place-row-place-9'));
    expect(screen.queryByTestId('visit-star-5')).toBeNull();
    expect(screen.queryByTestId('place-remove')).toBeNull();
  });

  it('lets you edit your own place even when the saved list no longer includes it', async () => {
    server.use(get('/api/places', []), get('/api/lists', []));
    renderScreen('place-1');
    expect(await screen.findByTestId('visit-star-5')).toBeTruthy();
    expect(screen.getByTestId('place-remove')).toBeTruthy();
  });

  it('puts search results on the map and saves one', async () => {
    mocks.searchNear.mockResolvedValue([appleCafe]);
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    fireEvent.change(screen.getByTestId('places-search'), { target: { value: 'coffee' } });
    fireEvent.click(await screen.findByTestId('place-row-apple:cafe'));
    expect(map().pins).toContainEqual(expect.objectContaining({ id: 'apple:cafe', saved: false }));
    fireEvent.click(screen.getByTestId('place-save'));
    expect(await sent('POST /api/places')).toMatchObject({
      googleMapsId: 'manual-apple-cafe',
      name: 'Monmouth Coffee',
    });
  });

  it('shows a saved place Apple matched even when the words are not in its record', async () => {
    mocks.searchNear.mockResolvedValue([
      { ...appleCafe, latitude: 51.5055, longitude: -0.091, title: 'Borough Market' },
    ]);
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    fireEvent.change(screen.getByTestId('places-search'), { target: { value: 'lunch nearby' } });
    await waitFor(() => expect(mocks.searchNear).toHaveBeenCalled());
    expect(await screen.findByTestId('place-row-place-1')).toBeTruthy();
    expect(screen.queryByTestId('place-row-apple:cafe')).toBeNull();
    expect(map().pins).toMatchObject([{ id: 'place-1', saved: true }]);
  });

  it('opens your own card when you tap a place on the map you already saved', async () => {
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    act(() =>
      map().onSelectPlace({
        nativeEvent: {
          place: { ...appleCafe, latitude: 51.5055, longitude: -0.091, title: 'Borough Market' },
        },
      }),
    );
    expect(screen.queryByTestId('place-save')).toBeNull();
    expect(await screen.findByTestId('visit-star-5')).toBeTruthy();
  });

  it('logs a visit from a star', async () => {
    renderScreen('place-1');
    fireEvent.click(await screen.findByTestId('visit-star-4'));
    fireEvent.click(screen.getByTestId('visit-submit'));
    expect(await sent('POST /api/places/place-1/visits')).toMatchObject({
      title: 'Borough Market',
      visitRating: 4,
    });
  });

  it('adds the place to a list and removes it only after confirming', async () => {
    renderScreen('place-1');
    fireEvent.click(await screen.findByTestId('place-list-list-1'));
    expect(await sent('POST /api/places/place-1/lists')).toEqual({ listIds: ['list-1'] });
    fireEvent.click(screen.getByTestId('place-remove'));
    expect(requests.some((request) => request.call.startsWith('DELETE'))).toBe(false);
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    await sent('DELETE /api/places/place-1');
  });

  it('opens directions, phone and website, and asks Omiro about the place', async () => {
    renderScreen('place-1');
    await screen.findByTestId('place-call');
    for (const action of ['directions', 'call', 'website', 'ask']) {
      fireEvent.click(screen.getByTestId(`place-${action}`));
    }
    expect(mocks.openURL.mock.calls.flat()).toEqual([
      'https://maps.apple.com/?daddr=51.5055%2C-0.091',
      'tel:+442074071002',
      'https://boroughmarket.org.uk/',
    ]);
    expect(mocks.push.mock.calls[0]?.[0].params.seed).toContain('Borough Market');
  });

  it('never opens a saved website that is not a web address', async () => {
    const unsafe = { ...boroughMarket, websiteUri: 'hakumi-dev://settings' };
    server.use(get('/api/places', [unsafe]), get('/api/places/place-1', unsafe));
    renderScreen('place-1');
    await screen.findByTestId('place-call');
    expect(screen.queryByTestId('place-website')).toBeNull();
  });

  it('shows distance once the phone shares where it is', async () => {
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    act(() => map().onUserLocation({ nativeEvent: { latitude: 51.5055, longitude: -0.1055 } }));
    expect(screen.getByTestId('place-row-place-1').textContent).toContain('1.0 km');
    act(() => map().onUserLocation({ nativeEvent: { denied: true } }));
    expect(mocks.alert).toHaveBeenCalledOnce();
  });

  it('offers a retry when a linked place or the saved places fail', async () => {
    server.use(get('/api/places', {}, 500), get('/api/places/missing', {}, 404));
    renderScreen('missing');
    fireEvent.click(await screen.findByText('Try again'));
    fireEvent.click(await screen.findByText('All places'));
    await screen.findByText('Saved places unavailable');
    server.use(get('/api/places', [boroughMarket]));
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('place-row-place-1')).toBeTruthy();
  });

  it('takes the sheet down when another screen covers the map', () => {
    mocks.focused = false;
    renderScreen();
    expect(mocks.sheetVisible.current).toBe(false);
  });
});
