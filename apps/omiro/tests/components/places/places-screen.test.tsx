// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useImperativeHandle } from 'react';
import type React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapFocus, MapPin } from '~/modules/omiro-maps';
import type { AppleMapPlace } from '~/services/location/apple-maps';

import { boroughMarket, pendingInvite, sharedList, visit } from '../../fixtures/places';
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
  locate: vi.fn(),
  openURL: vi.fn(),
  prompt: vi.fn(),
  push: vi.fn(),
  searchNear: vi.fn(),
  share: vi.fn(),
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
    FlatList: ({
      data,
      ListEmptyComponent,
      renderItem,
    }: {
      data: unknown[];
      ListEmptyComponent: React.ReactNode;
      renderItem: (row: { item: unknown }) => React.ReactNode;
    }) => (
      <div>
        {data.length === 0
          ? ListEmptyComponent
          : data.map((item, index) => <div key={index}>{renderItem({ item })}</div>)}
      </div>
    ),
    ScrollView: Box,
    Share: { share: mocks.share },
    StyleSheet: { absoluteFill: {} },
    Switch: ({
      onValueChange,
      testID,
      value,
    }: {
      onValueChange: (value: boolean) => void;
      testID: string;
      value: boolean;
    }) => (
      <input
        checked={value}
        data-testid={testID}
        onChange={(event) => onValueChange(event.target.checked)}
        type="checkbox"
      />
    ),
    Text: Box,
    View: Box,
  };
});
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/fade-scroll-row', () => ({
  FadeScrollRow: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('~/components/ui/EmptyState', () => ({ EmptyState: () => null }));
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
vi.mock(
  '~/components/ui/pressable-row',
  async () => (await import('../../mocks/pressables')).pressableRowMock,
);
vi.mock('~/constants', () => ({ WEB_BASE_URL: 'https://web.test' }));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ currentUser: { id: 'user-1' } }),
}));
vi.mock('~/modules/omiro-maps', () => ({
  default: { searchNear: mocks.searchNear },
  LookAround: () => null,
  PlacesMap: ({ ref, ...props }: MapProps & { ref?: React.Ref<unknown> }) => {
    useImperativeHandle(ref, () => ({ showUserLocation: mocks.locate }));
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
  mocks.share.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});

afterAll(() => server.close());

function renderScreen(initialPlaceId?: string, inviteToken?: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        <PlacesScreen initialPlaceId={initialPlaceId} inviteToken={inviteToken} />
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

describe('visits', () => {
  beforeEach(() => server.use(get('/api/places/place-1/visits', [visit])));

  it('edits a visit without touching its time of day', async () => {
    renderScreen('place-1');
    fireEvent.click(await screen.findByTestId('place-visit-visit-1'));
    fireEvent.change(screen.getByTestId('visit-note'), { target: { value: 'Go late' } });
    fireEvent.click(screen.getAllByTestId('visit-submit').at(-1)!);
    expect(await sent('PATCH /api/places/visits/visit-1')).toEqual({
      visitNotes: 'Go late',
      visitRating: 4,
    });
    expect(await screen.findByTestId('place-visit-visit-1')).toBeTruthy();
  });

  it('edits who was there, its tags and its title, and sends only what changed', async () => {
    renderScreen('place-1');
    fireEvent.click(await screen.findByTestId('place-visit-visit-1'));
    fireEvent.change(screen.getByTestId('visit-people'), { target: { value: 'Ana, Ben , Ana,' } });
    fireEvent.change(screen.getByTestId('visit-tags'), { target: { value: 'lunch' } });
    fireEvent.change(screen.getByTestId('visit-title'), { target: { value: '' } });
    fireEvent.click(screen.getAllByTestId('visit-submit').at(-1)!);
    expect(await sent('PATCH /api/places/visits/visit-1')).toEqual({
      people: ['Ana', 'Ben'],
      tags: ['lunch'],
      title: 'Borough Market',
      visitNotes: 'Go early',
      visitRating: 4,
    });
  });

  it('deletes a visit only after confirming', async () => {
    renderScreen('place-1');
    fireEvent.click(await screen.findByTestId('place-visit-visit-1'));
    fireEvent.click(screen.getByTestId('visit-delete'));
    expect(requests.some((request) => request.call.startsWith('DELETE'))).toBe(false);
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    await sent('DELETE /api/places/visits/visit-1');
  });
});

describe('visit history', () => {
  async function openVisits() {
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    fireEvent.click(screen.getByTestId('places-visits'));
    await screen.findByTestId('visit-row-visit-1');
  }

  it('groups every visit by month, opens its place and comes back to the same search', async () => {
    await openVisits();
    expect(screen.getByText('May 2026')).toBeTruthy();
    expect(screen.getByTestId('visit-row-visit-1').getAttribute('aria-label')).toBe(
      'Borough Market, May 14, 2026 · Dinner · With Ana, ★ 4.0',
    );
    expect(screen.getByTestId('visit-row-visit-2')).toHaveProperty('disabled', true);
    expect(map().pins.map((pin) => pin.id)).toEqual(['place-1']);

    fireEvent.change(screen.getByTestId('visits-search'), { target: { value: 'ana lunch' } });
    expect(screen.queryByText('March 2026')).toBeNull();
    fireEvent.click(screen.getByTestId('visit-row-visit-1'));
    expect(screen.getByTestId('place-name').textContent).toBe('Borough Market');
    fireEvent.click(screen.getByTestId('place-close'));
    expect(screen.getByTestId('visits-search')).toHaveProperty('value', 'ana lunch');
    fireEvent.click(screen.getByTestId('visits-close'));
    expect(screen.getByTestId('places-browse')).toBeTruthy();
  });

  it('says when there are none, and offers a retry when they do not load', async () => {
    server.use(get('/api/places/visits', {}, 500));
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    fireEvent.click(screen.getByTestId('places-visits'));
    const retry = await screen.findByTestId('visits-retry');
    server.use(get('/api/places/visits', []));
    fireEvent.click(retry);
    expect(await screen.findByText('No visits yet')).toBeTruthy();
  });
});

describe('adding a place by hand', () => {
  async function startAdding() {
    renderScreen();
    await screen.findByTestId('place-row-place-1');
    fireEvent.change(screen.getByTestId('places-search'), { target: { value: 'Nan’s house' } });
    fireEvent.click(await screen.findByTestId('places-add'));
  }

  it('takes the words searched for as its name and finds the address on the map', async () => {
    await startAdding();
    mocks.searchNear.mockResolvedValue([appleCafe]);
    expect(screen.getByTestId('new-place-name')).toHaveProperty('value', 'Nan’s house');
    fireEvent.change(screen.getByTestId('new-place-address'), { target: { value: '2 Park St' } });
    fireEvent.click(await screen.findByTestId('new-place-suggestion-0'));
    expect(map().pins).toContainEqual(expect.objectContaining({ id: 'draft', saved: false }));
    expect(map().focus?.key).toBe('draft:51.5052,-0.0915');
    fireEvent.click(screen.getByTestId('new-place-save'));
    expect(await sent('POST /api/places')).toEqual({
      address: '2 Park St, London',
      googleMapsId: expect.stringMatching(/^manual-[0-9a-f-]{36}$/),
      latitude: 51.5052,
      longitude: -0.0915,
      name: 'Nan’s house',
    });
    expect(await screen.findByTestId('place-card')).toBeTruthy();
    expect(map().pins.some((pin) => pin.id === 'draft')).toBe(false);
  });

  it('can be where the phone is', async () => {
    await startAdding();
    fireEvent.click(screen.getByTestId('new-place-here'));
    expect(mocks.locate).toHaveBeenCalledOnce();
    act(() => map().onUserLocation({ nativeEvent: { latitude: 51.5, longitude: -0.1 } }));
    fireEvent.click(screen.getByTestId('new-place-save'));
    expect(await sent('POST /api/places')).toMatchObject({
      address: null,
      latitude: 51.5,
      longitude: -0.1,
    });
  });

  it('keeps what was typed and the same id when saving fails', async () => {
    server.use(http.post(`${API}/api/places`, () => HttpResponse.json({}, { status: 500 })));
    await startAdding();
    fireEvent.click(screen.getByTestId('new-place-save'));
    await waitFor(() => expect(mocks.alert).toHaveBeenCalledWith('Could not save this place'));
    expect(screen.getByTestId('new-place-name')).toHaveProperty('value', 'Nan’s house');
    fireEvent.click(screen.getByTestId('new-place-save'));
    await waitFor(() =>
      expect(requests.filter(({ call }) => call === 'POST /api/places')).toHaveLength(2),
    );
    const [first, second] = requests.filter(({ call }) => call === 'POST /api/places');
    expect(second?.body).toEqual(first?.body);
  });
});

describe('sharing lists', () => {
  async function openList(id: string) {
    renderScreen();
    fireEvent.click(await screen.findByTestId(`places-list-${id}`));
    fireEvent.click(screen.getByTestId('places-list-options'));
  }

  it('invites someone and hands over the link to pass on', async () => {
    await openList('list-2');
    fireEvent.click(screen.getByTestId('list-invite'));
    act(() => mocks.prompt.mock.calls[0]?.[2][1].onPress(' ben@example.com '));
    expect(await sent('POST /api/lists/list-2/invites')).toEqual({
      invitedUserEmail: 'ben@example.com',
    });
    await waitFor(() =>
      expect(mocks.share).toHaveBeenCalledWith({ url: 'https://web.test/share/invite/token-1' }),
    );
  });

  it('says why an invite failed', async () => {
    await openList('list-2');
    server.use(
      http.post(`${API}/api/lists/list-2/invites`, () =>
        HttpResponse.json({ message: 'You cannot invite yourself' }, { status: 409 }),
      ),
    );
    fireEvent.click(screen.getByTestId('list-invite'));
    act(() => mocks.prompt.mock.calls[0]?.[2][1].onPress('me@example.com'));
    await waitFor(() =>
      expect(mocks.alert).toHaveBeenCalledWith(
        'Could not invite them',
        'You cannot invite yourself',
      ),
    );
    expect(mocks.share).not.toHaveBeenCalled();
  });

  it('takes back an invite, removes a person, and turns the public link off', async () => {
    await openList('list-2');
    fireEvent.click(await screen.findByTestId('list-revoke-invite-1'));
    await sent('DELETE /api/lists/list-2/invites/invite-1');
    fireEvent.click(screen.getByTestId('list-remove-user-2'));
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    await sent('DELETE /api/lists/list-2/collaborators/user-2');
    fireEvent.click(screen.getByTestId('list-public'));
    expect(await sent('PATCH /api/lists/list-2')).toEqual({ isPublic: false });
  });

  it('edits the description of your own list, and can clear it', async () => {
    await openList('list-2');
    fireEvent.click(screen.getByTestId('list-edit-description'));
    act(() => mocks.prompt.mock.calls[0]?.[2][1].onPress(' Near the river '));
    expect(await sent('PATCH /api/lists/list-2')).toEqual({ description: 'Near the river' });
    requests.length = 0;
    fireEvent.click(screen.getByTestId('list-edit-description'));
    act(() => mocks.prompt.mock.calls[1]?.[2][1].onPress(''));
    expect(await sent('PATCH /api/lists/list-2')).toEqual({ description: null });
  });

  it('takes a place someone else saved out of a shared list after confirming', async () => {
    renderScreen();
    fireEvent.click(await screen.findByTestId('places-list-list-1'));
    fireEvent.click(screen.getByTestId('place-row-place-9'));
    fireEvent.click(screen.getByTestId('place-remove-from-list-1'));
    expect(requests.some((request) => request.call.startsWith('DELETE'))).toBe(false);
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    await sent('DELETE /api/places/place-9/lists/list-1');
    await waitFor(() => expect(screen.queryByTestId('place-card')).toBeNull());
  });

  it('does not offer that on a list you can only look at', async () => {
    server.use(get('/api/lists', [{ ...sharedList, hasAccess: false }]));
    renderScreen();
    fireEvent.click(await screen.findByTestId('places-list-list-1'));
    fireEvent.click(screen.getByTestId('place-row-place-9'));
    expect(screen.queryByTestId('place-remove-from-list-1')).toBeNull();
  });

  it('deletes a list after confirming and goes back to all places', async () => {
    await openList('list-2');
    fireEvent.click(screen.getByTestId('list-delete'));
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    await sent('DELETE /api/lists/list-2');
    expect(await screen.findByTestId('place-row-place-1')).toBeTruthy();
  });

  it('only shows people on a list someone else owns', async () => {
    await openList('list-1');
    expect(screen.getByTestId('list-person-user-2')).toBeTruthy();
    for (const id of ['list-invite', 'list-delete', 'list-remove-user-2', 'list-public']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(requests.some(({ call }) => call === 'GET /api/lists/list-1/invites')).toBe(false);
  });

  it('joins a shared list and shows it, or declines', async () => {
    server.use(get('/api/lists/invites/received', [pendingInvite]));
    renderScreen();
    fireEvent.click(await screen.findByTestId('places-invite-accept-invite-1'));
    expect(await sent('POST /api/lists/invites/accept')).toEqual({
      listId: 'list-1',
      token: 'token-1',
    });
    expect(await screen.findByTestId('place-row-place-9')).toBeTruthy();

    fireEvent.click(screen.getByTestId('places-list-all'));
    fireEvent.click(await screen.findByTestId('places-invite-decline-invite-1'));
    await sent('POST /api/lists/invites/decline');
  });

  it('says so when an opened invite link is no longer waiting for you', async () => {
    renderScreen(undefined, 'spent-token');
    await waitFor(() =>
      expect(mocks.alert).toHaveBeenCalledWith('Invite not found', expect.any(String)),
    );
  });
});
