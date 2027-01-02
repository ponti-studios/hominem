// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapFocus, MapPin } from '~/modules/omiro-maps';
import type { AppleMapPlace } from '~/services/location/apple-maps';

import { boroughMarket, sharedList } from '../../fixtures/places';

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
  deletePlace: vi.fn(),
  focused: true,
  logVisit: vi.fn(),
  openURL: vi.fn(),
  prompt: vi.fn(),
  push: vi.fn(),
  savePlace: vi.fn(),
  search: vi.fn(),
  setInList: vi.fn(),
  sheetVisible: { current: false },
  usePlace: vi.fn(),
  usePlaceLists: vi.fn(),
  usePlaces: vi.fn(),
  usePlaceVisits: vi.fn(),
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
vi.mock('~/modules/omiro-maps', () => ({
  LookAround: () => null,
  PlacesMap: (props: MapProps) => {
    mapProps = props;
    return null;
  },
}));
vi.mock('~/services/places/use-place-search', () => ({ usePlaceSearch: mocks.search }));
vi.mock('~/services/places/use-places', () => ({
  useCreatePlaceList: () => ({ mutate: vi.fn() }),
  useDeletePlace: () => ({ isPending: false, mutate: mocks.deletePlace }),
  useLogVisit: () => ({ isPending: false, mutate: mocks.logVisit }),
  usePlace: mocks.usePlace,
  usePlaceLists: mocks.usePlaceLists,
  usePlaces: mocks.usePlaces,
  usePlaceVisits: mocks.usePlaceVisits,
  useSavePlace: () => ({ isPending: false, mutate: mocks.savePlace }),
  useSetPlaceInList: () => ({ isPending: false, mutate: mocks.setInList }),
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
const idle = { data: undefined, isError: false, isPending: false, refetch: vi.fn() };
const noResults = { isError: false, isSearching: false, results: [], retry: vi.fn() };
const map = () => {
  if (!mapProps) {
    throw new Error('The map is not rendered');
  }
  return mapProps;
};

beforeEach(() => {
  mocks.focused = true;
  mocks.openURL.mockResolvedValue(true);
  mocks.search.mockReturnValue(noResults);
  mocks.usePlaces.mockReturnValue({ ...idle, data: [boroughMarket] });
  mocks.usePlaceLists.mockReturnValue({ ...idle, data: [sharedList] });
  mocks.usePlace.mockImplementation((id?: string) => ({
    ...idle,
    data: id === boroughMarket.id ? boroughMarket : undefined,
  }));
  mocks.usePlaceVisits.mockReturnValue({ ...idle, data: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PlacesScreen', () => {
  it('pins saved places and opens the same card from a row or a pin', () => {
    render(<PlacesScreen />);
    expect(map().pins).toMatchObject([{ id: 'place-1', saved: true }]);
    fireEvent.click(screen.getByTestId('place-row-place-1'));
    expect(screen.getByTestId('place-name').textContent).toBe('Borough Market');
    expect(map().focus?.key).toBe('place:place-1');

    fireEvent.click(screen.getByTestId('place-close'));
    expect(screen.queryByTestId('place-card')).toBeNull();
    expect(map().focus?.key).toBe('place:place-1');

    act(() => map().onSelectPin({ nativeEvent: { id: 'place-1' } }));
    expect(screen.getByTestId('place-card')).toBeTruthy();
  });

  it('filters the map and the sheet by list, with no editing of places others saved', () => {
    render(<PlacesScreen />);
    fireEvent.click(screen.getByTestId('places-list-list-1'));
    expect(map().pins.map((pin) => pin.title)).toEqual(['Roscioli']);
    fireEvent.click(screen.getByTestId('place-row-place-9'));
    expect(screen.queryByTestId('visit-star-5')).toBeNull();
    expect(screen.queryByTestId('place-remove')).toBeNull();
  });

  it('puts search results on the map and saves one', () => {
    mocks.search.mockReturnValue({ ...noResults, results: [appleCafe] });
    render(<PlacesScreen />);
    fireEvent.change(screen.getByTestId('places-search'), { target: { value: 'coffee' } });
    expect(map().pins).toMatchObject([{ id: 'apple:cafe', saved: false }]);
    fireEvent.click(screen.getByTestId('place-row-apple:cafe'));
    fireEvent.click(screen.getByTestId('place-save'));
    expect(mocks.savePlace.mock.calls[0]?.[0]).toMatchObject({
      googleMapsId: 'manual-apple-cafe',
      name: 'Monmouth Coffee',
    });
  });

  it('opens your own card when you tap a place on the map you already saved', () => {
    render(<PlacesScreen />);
    act(() =>
      map().onSelectPlace({
        nativeEvent: {
          place: { ...appleCafe, latitude: 51.5055, longitude: -0.091, title: 'Borough Market' },
        },
      }),
    );
    expect(screen.queryByTestId('place-save')).toBeNull();
    expect(screen.getByTestId('visit-star-5')).toBeTruthy();
  });

  it('logs a visit from a star', () => {
    render(<PlacesScreen initialPlaceId="place-1" />);
    fireEvent.click(screen.getByTestId('visit-star-4'));
    fireEvent.click(screen.getByTestId('visit-submit'));
    expect(mocks.logVisit.mock.calls[0]?.[0]).toMatchObject({
      title: 'Borough Market',
      visitRating: 4,
    });
  });

  it('adds the place to a list and removes it only after confirming', () => {
    render(<PlacesScreen initialPlaceId="place-1" />);
    fireEvent.click(screen.getByTestId('place-list-list-1'));
    expect(mocks.setInList.mock.calls[0]?.[0]).toEqual({
      included: true,
      listId: 'list-1',
      placeId: 'place-1',
    });
    fireEvent.click(screen.getByTestId('place-remove'));
    expect(mocks.deletePlace).not.toHaveBeenCalled();
    mocks.alert.mock.calls[0]?.[2][1].onPress();
    expect(mocks.deletePlace.mock.calls[0]?.[0]).toBe('place-1');
  });

  it('opens directions, phone and website, and asks Omiro about the place', () => {
    render(<PlacesScreen initialPlaceId="place-1" />);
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

  it('never opens a saved website that is not a web address', () => {
    mocks.usePlace.mockReturnValue({
      ...idle,
      data: { ...boroughMarket, websiteUri: 'hakumi-dev://settings' },
    });
    render(<PlacesScreen initialPlaceId="place-1" />);
    expect(screen.queryByTestId('place-website')).toBeNull();
  });

  it('shows distance once the phone shares where it is', () => {
    render(<PlacesScreen />);
    act(() => map().onUserLocation({ nativeEvent: { latitude: 51.5055, longitude: -0.1055 } }));
    expect(screen.getByTestId('place-row-place-1').textContent).toContain('1.0 km');
    act(() => map().onUserLocation({ nativeEvent: { denied: true } }));
    expect(mocks.alert).toHaveBeenCalledOnce();
  });

  it('offers a retry when a linked place or the saved places fail', () => {
    const refetch = vi.fn();
    mocks.usePlace.mockReturnValue({ ...idle, isError: true, refetch });
    render(<PlacesScreen initialPlaceId="missing" />);
    fireEvent.click(screen.getByText('Try again'));
    expect(refetch).toHaveBeenCalledOnce();
    mocks.usePlaces.mockReturnValue({ ...idle, isError: true, refetch });
    fireEvent.click(screen.getByText('All places'));
    fireEvent.click(screen.getByText('Try again'));
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('takes the sheet down when another screen covers the map', () => {
    mocks.focused = false;
    render(<PlacesScreen />);
    expect(mocks.sheetVisible.current).toBe(false);
  });
});
