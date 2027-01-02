// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeCollection, makeItem, ownDetail, pendingInvite } from '../../fixtures/collections';
import { collectionsHandlers, page } from '../../mocks/collections-api';
import { API, get, requests, server } from '../../mocks/places-api';
import { dialogs } from '../../mocks/react-native';

const router = vi.hoisted(() => ({ dismissTo: vi.fn(), push: vi.fn() }));

vi.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options: { headerRight?: () => React.ReactNode; title?: string } }) => (
      <header>
        {options.title}
        {options.headerRight?.()}
      </header>
    ),
  },
  useRouter: () => router,
}));
vi.mock('react-native', async () => (await import('../../mocks/react-native')).reactNativeMock);
vi.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  default: ({
    children,
    renderRightActions,
  }: {
    children: React.ReactNode;
    renderRightActions: () => React.ReactNode;
  }) => (
    <div>
      {children}
      {renderRightActions()}
    </div>
  ),
}));
vi.mock('@expo/ui/community/datetime-picker', () => ({ default: () => null }));
vi.mock('~/components/theme', async () => ({
  ...(await import('../../mocks/theme')).themeModuleMock,
  hairline: 1,
}));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/react-native')).textFieldMock,
);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/button', async () => (await import('../../mocks/pressables')).buttonMock);
vi.mock(
  '~/components/ui/icon-button',
  async () => (await import('../../mocks/pressables')).iconButtonMock,
);
vi.mock('~/components/ui/EmptyState', () => ({
  EmptyState: ({
    action,
    title,
  }: {
    action?: { label: string; onPress: () => void };
    title: string;
  }) => (
    <div>
      <p>{title}</p>
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
}));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ currentUser: { id: 'user-1' } }),
}));

const { CollectionsScreen } = await import('~/components/collections/CollectionsScreen');
const { CollectionScreen } = await import('~/components/collections/CollectionScreen');
const { CollectionDetailsScreen } =
  await import('~/components/collections/CollectionDetailsScreen');
const { AddItemsScreen } = await import('~/components/collections/AddItemsScreen');
const { AddToCollectionScreen } = await import('~/components/collections/AddToCollectionScreen');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  server.use(...collectionsHandlers);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function show(element: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        {element}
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
const calls = (call: string) => requests.filter((request) => request.call === call).length;
const press = async (testID: string) => fireEvent.click(await screen.findByTestId(testID));
const confirm = () => act(() => dialogs.alert.mock.calls.at(-1)?.[2][1].onPress());
const answerPrompt = (button: number, text: string) =>
  act(() => dialogs.prompt.mock.calls.at(-1)?.[2][button].onPress(text));
const fail = (method: 'delete' | 'patch' | 'post', path: string, status = 500) =>
  server.use(http[method](`${API}${path}`, () => HttpResponse.json({}, { status })));
const asRole = (viewerRole: 'editor' | 'viewer') =>
  server.use(get('/api/collections/col-1', { ...ownDetail, viewerRole }));

describe('CollectionsScreen', () => {
  it('lists collections and opens one', async () => {
    show(<CollectionsScreen />);
    await press('collection-col-1');
    expect(router.push).toHaveBeenCalledWith('/(protected)/collections/col-1');
  });

  it('looks past pages with nothing shared until it finds something', async () => {
    const shared = makeCollection({ id: 'col-3', name: 'Ours', shared: true });
    server.use(
      http.get(`${API}/api/collections`, ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('cursor') ? page([shared]) : page([], 'next'),
        ),
      ),
    );
    show(<CollectionsScreen />);
    await press('collections-shared');
    expect(await screen.findByText('Ours')).toBeTruthy();
  });

  it('says when nothing is shared', async () => {
    show(<CollectionsScreen />);
    await screen.findByTestId('collection-col-1');
    await press('collections-shared');
    expect(screen.getByText('Nothing shared yet')).toBeTruthy();
  });

  it('creates a collection from its name and opens it', async () => {
    show(<CollectionsScreen />);
    await press('collections-new');
    answerPrompt(1, ' Porto ');
    expect(await sent('POST /api/collections')).toEqual({ name: 'Porto', visibility: 'private' });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/(protected)/collections/col-2'));
  });

  it('asks again with the name kept when creating fails', async () => {
    fail('post', '/api/collections');
    show(<CollectionsScreen />);
    await press('collections-new');
    answerPrompt(1, 'Porto');
    await waitFor(() => expect(dialogs.prompt).toHaveBeenCalledTimes(2));
    expect(dialogs.prompt.mock.calls[1]?.[4]).toBe('Porto');
  });

  it('joins or declines an invite', async () => {
    server.use(get('/api/collections/invites', { count: 1, invites: [pendingInvite] }));
    show(<CollectionsScreen />);
    await press('collection-decline-col-9');
    await sent('POST /api/collections/invites/col-9/decline');
    await waitFor(() =>
      expect(screen.getByTestId('collection-join-col-9').hasAttribute('disabled')).toBe(false),
    );
    await press('collection-join-col-9');
    await sent('POST /api/collections/invites/col-9/accept');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/(protected)/collections/col-9'));
  });

  it('offers a retry when the list or the response is broken', async () => {
    server.use(get('/api/collections', { collections: [{ id: 1 }], nextCursor: null }));
    show(<CollectionsScreen />);
    await screen.findByText('Collections unavailable');
    server.use(...collectionsHandlers);
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('collection-col-1')).toBeTruthy();
  });
});

describe('CollectionScreen', () => {
  it('opens the items Omiro has a screen for', async () => {
    show(<CollectionScreen id="col-1" />);
    await press('collection-item-note-1');
    await press('collection-item-place-1');
    await press('collection-item-trip-1');
    await press('collection-item-person-9');
    expect(router.push.mock.calls.flat()).toEqual([
      '/(protected)/notes/note-1',
      '/(protected)/places/place-1',
    ]);
  });

  it('removes an item after confirming', async () => {
    show(<CollectionScreen id="col-1" />);
    await press('collection-item-remove-place-1');
    expect(requests.some(({ call }) => call.startsWith('DELETE'))).toBe(false);
    confirm();
    await sent('DELETE /api/collections/col-1/items/places/place-1');
  });

  it('only lets a viewer look', async () => {
    asRole('viewer');
    show(<CollectionScreen id="col-1" />);
    await screen.findByTestId('collection-item-note-1');
    expect(screen.queryByTestId('collection-add')).toBeNull();
    expect(screen.queryByTestId('collection-item-remove-note-1')).toBeNull();
    expect(screen.getByTestId('collection-details')).toBeTruthy();
  });

  it('still opens when it holds something this version does not know', async () => {
    server.use(
      get('/api/collections/col-1', {
        ...ownDetail,
        items: [{ ...makeItem(), entityType: 'podcasts' }, makeItem()],
      }),
    );
    show(<CollectionScreen id="col-1" />);
    expect(await screen.findByTestId('collection-item-note-1')).toBeTruthy();
  });

  it('has an empty, a missing and a failed state', async () => {
    server.use(get('/api/collections/col-1', { ...ownDetail, items: [] }));
    show(<CollectionScreen id="col-1" />);
    fireEvent.click(await screen.findByText('Add items'));
    expect(router.push).toHaveBeenCalledWith('/(protected)/collections/col-1/add');
    cleanup();

    server.use(
      get('/api/collections/col-1', { collection: null, items: [], members: [], viewerRole: null }),
    );
    show(<CollectionScreen id="col-1" />);
    await screen.findByText('Collection not found');
    cleanup();

    server.use(get('/api/collections/col-1', {}, 500));
    show(<CollectionScreen id="col-1" />);
    await screen.findByText('Collection unavailable');
  });
});

describe('CollectionDetailsScreen', () => {
  const type = async (testID: string, value: string) => {
    const field = await screen.findByTestId(testID);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };

  it('renames, describes and shares', async () => {
    show(<CollectionDetailsScreen id="col-1" />);
    await type('collection-name', 'Lisbon in May');
    expect(await sent('PATCH /api/collections/col-1')).toEqual({ name: 'Lisbon in May' });
    requests.length = 0;
    await type('collection-description-input', 'Food and views');
    expect(await sent('PATCH /api/collections/col-1')).toEqual({ description: 'Food and views' });
    requests.length = 0;
    await press('collection-visibility');
    expect(await sent('PATCH /api/collections/col-1')).toEqual({ visibility: 'shared' });
  });

  it('keeps a name that did not save, and tries once more on the way out', async () => {
    fail('patch', '/api/collections/col-1');
    show(<CollectionDetailsScreen id="col-1" />);
    await type('collection-name', 'Porto');
    await screen.findByText('Couldn’t save. Try again');
    expect(screen.getByTestId('collection-name').getAttribute('value')).toBe('Porto');
    cleanup();
    await waitFor(() => expect(calls('PATCH /api/collections/col-1')).toBe(2));
  });

  it('invites with a role, and asks again with the address when it fails', async () => {
    fail('post', '/api/collections/col-1/members', 400);
    show(<CollectionDetailsScreen id="col-1" />);
    await press('collection-invite');
    answerPrompt(2, 'cleo@example.com');
    expect(await sent('POST /api/collections/col-1/members')).toEqual({
      email: 'cleo@example.com',
      role: 'editor',
    });
    await waitFor(() => expect(dialogs.prompt).toHaveBeenCalledTimes(2));
    expect(dialogs.prompt.mock.calls[1]?.[4]).toBe('cleo@example.com');
  });

  it('changes a role, removes someone after confirming, and takes back an invite', async () => {
    show(<CollectionDetailsScreen id="col-1" />);
    const choose = (index: number) => act(() => dialogs.actionSheet.mock.calls.at(-1)?.[1](index));
    await press('collection-member-member-2');
    choose(0);
    expect(await sent('PATCH /api/collections/col-1/members/member-2')).toEqual({
      role: 'viewer',
    });
    choose(1);
    expect(calls('DELETE /api/collections/col-1/members/member-2')).toBe(0);
    confirm();
    await sent('DELETE /api/collections/col-1/members/member-2');

    await press('collection-member-member-3');
    choose(1);
    await sent('DELETE /api/collections/col-1/members/member-3');
  });

  it('deletes after confirming and goes back to the list', async () => {
    show(<CollectionDetailsScreen id="col-1" />);
    await press('collection-delete');
    confirm();
    await sent('DELETE /api/collections/col-1');
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(protected)/collections'));
  });

  it('gives an editor only the people and a way to leave', async () => {
    asRole('editor');
    show(<CollectionDetailsScreen id="col-1" />);
    await press('collection-leave');
    for (const id of ['collection-name', 'collection-invite', 'collection-delete']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    await press('collection-member-member-3');
    expect(dialogs.actionSheet).not.toHaveBeenCalled();
    confirm();
    await sent('POST /api/collections/col-1/leave');
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalled());
  });
});

describe('AddItemsScreen', () => {
  it('adds a note that is not in yet and removes one that is', async () => {
    show(<AddItemsScreen id="col-1" />);
    await press('collection-candidate-note-2');
    expect(await sent('POST /api/collections/col-1/items')).toEqual({
      entityId: 'note-2',
      entityType: 'notes',
    });
    await press('collection-candidate-note-1');
    await sent('DELETE /api/collections/col-1/items/notes/note-1');
    expect(screen.queryByText('Flights')).toBeNull();
  });

  it('searches notes on the server and places here', async () => {
    server.use(
      get('/api/notes/search', {
        nextCursor: null,
        notes: [{ excerpt: null, id: 'note-7', title: 'Old budget' }],
      }),
    );
    show(<AddItemsScreen id="col-1" />);
    fireEvent.change(await screen.findByTestId('collection-add-search'), {
      target: { value: 'budget' },
    });
    expect(await screen.findByText('Old budget')).toBeTruthy();
    await press('collection-add-places');
    expect(await screen.findByText('No matches')).toBeTruthy();
    fireEvent.change(screen.getByTestId('collection-add-search'), { target: { value: 'borough' } });
    expect(await screen.findByText('Borough Market')).toBeTruthy();
  });

  it('puts the check back when adding fails', async () => {
    fail('post', '/api/collections/col-1/items');
    show(<AddItemsScreen id="col-1" />);
    await press('collection-candidate-note-2');
    await waitFor(() => expect(dialogs.alert).toHaveBeenCalledWith('Couldn’t add it'));
    expect(screen.getByTestId('collection-candidate-note-2').getAttribute('aria-pressed')).toBe(
      'false',
    );
  });
});

describe('AddToCollectionScreen', () => {
  it('shows where a note is and takes it out', async () => {
    server.use(
      get('/api/collections/membership', {
        count: 1,
        membership: [{ collectionId: 'col-1', entityId: 'note-1', entityType: 'notes' }],
      }),
    );
    show(<AddToCollectionScreen noteId="note-1" />);
    const row = await screen.findByTestId('add-to-col-1');
    expect(row.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(row);
    await sent('DELETE /api/collections/col-1/items/notes/note-1');
  });

  it('makes a collection with the note already in it', async () => {
    show(<AddToCollectionScreen noteId="note-1" />);
    await press('add-to-new-collection');
    answerPrompt(1, 'Porto');
    expect(await sent('POST /api/collections/col-2/items')).toEqual({
      entityId: 'note-1',
      entityType: 'notes',
    });
  });

  it('says so when the collection is only for looking at', async () => {
    fail('post', '/api/collections/col-1/items', 404);
    show(<AddToCollectionScreen noteId="note-1" />);
    await press('add-to-col-1');
    await waitFor(() =>
      expect(dialogs.alert).toHaveBeenCalledWith('You can only view this collection'),
    );
  });
});
