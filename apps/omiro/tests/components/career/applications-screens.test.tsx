// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applicationDetail,
  screeningApplication,
  wishlistApplication,
} from '../../fixtures/career-applications';
import { applicationHandlers, pickedFile } from '../../mocks/career-applications-api';
import { API, get, requests, server } from '../../mocks/places-api';
import { alert, pickFromSheet, pressAlert } from '../../mocks/screen';

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  download: vi.fn(),
  openURL: vi.fn(),
  pick: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  share: vi.fn(),
}));

vi.mock('expo-router', async () => ({
  Stack: (await import('../../mocks/screen')).StackMock,
  useLocalSearchParams: () => ({ id: 'app-1' }),
  useRouter: () => ({ back: mocks.back, push: mocks.push, replace: mocks.replace }),
}));
vi.mock('expo-linking', () => ({ openURL: mocks.openURL }));
vi.mock('expo-sharing', () => ({ shareAsync: mocks.share }));
vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  downloadAsync: mocks.download,
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mocks.pick }));
vi.mock('@expo/ui/community/datetime-picker', () => ({ default: () => null }));
vi.mock('react-native', async () => (await import('../../mocks/screen')).reactNativeMock);
vi.mock('@shopify/flash-list', async () => (await import('../../mocks/screen')).flashListMock);
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/fade-scroll-row', () => ({
  FadeScrollRow: ({ children }: { children: ReactElement }) => <div>{children}</div>,
}));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/screen')).textFieldMock,
);
vi.mock('~/components/ui/button', async () => (await import('../../mocks/screen')).pressMock);
vi.mock('~/components/ui/chip', async () => (await import('../../mocks/screen')).pressMock);
vi.mock('~/components/ui/icon-button', async () => (await import('../../mocks/screen')).pressMock);
vi.mock(
  '~/components/ui/pressable-row',
  async () => (await import('../../mocks/screen')).pressMock,
);
vi.mock(
  '~/components/ui/action-menu',
  async () => (await import('../../mocks/screen')).actionMenuMock,
);
vi.mock(
  '~/components/ui/EmptyState',
  async () => (await import('../../mocks/screen')).emptyStateMock,
);

const { ApplicationsScreen } = await import('~/components/career/ApplicationsScreen');
const { ApplicationScreen } = await import('~/components/career/ApplicationScreen');
const { EditApplicationScreen, NewApplicationScreen } =
  await import('~/components/career/ApplicationForm');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  server.use(...applicationHandlers);
  mocks.openURL.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function renderScreen(element: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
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
    const request = requests.findLast((candidate) => candidate.call === `POST /api/career${call}`);
    expect(request).toBeDefined();
    return request?.body;
  });
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
const fail = (path: string, message = 'No luck') =>
  server.use(
    http.post(`${API}/api/career${path}`, () => HttpResponse.json({ message }, { status: 500 })),
  );

describe('applications', () => {
  it('lists them, opens one, and leaves out a role that only repeats the company', async () => {
    renderScreen(<ApplicationsScreen />);
    const row = await screen.findByTestId('application-row-app-1');
    expect(row.textContent).toContain('Platform Engineer');
    expect(screen.getByTestId('application-row-app-2').textContent).toBe('Globex');
    fireEvent.click(row);
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/applications/app-1');
  });

  it('changes a status from the list', async () => {
    renderScreen(<ApplicationsScreen />);
    await screen.findByTestId('application-row-app-2');
    press('application-status-app-2');
    act(() => pickFromSheet('Applied'));
    expect(await sent('/applications/update')).toEqual({
      data: { status: 'APPLIED' },
      id: 'app-2',
    });
  });

  it('says when a status could not be changed', async () => {
    fail('/applications/update');
    renderScreen(<ApplicationsScreen />);
    await screen.findByTestId('application-row-app-2');
    press('application-status-app-2');
    act(() => pickFromSheet('Applied'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not change the status'));
    expect(screen.getByTestId('application-status-app-2').textContent).toBe('Wishlist');
  });

  it('asks the API for one status', async () => {
    server.use(
      http.get(`${API}/api/career/applications`, ({ request }) => {
        const status = new URL(request.url).searchParams.get('status');
        return HttpResponse.json({
          applications: status === 'WISHLIST' ? [wishlistApplication] : [screeningApplication],
          next: null,
        });
      }),
    );
    renderScreen(<ApplicationsScreen />);
    await screen.findByTestId('application-row-app-1');
    press('applications-filter-wishlist');
    expect(await screen.findByTestId('application-row-app-2')).toBeTruthy();
    expect(screen.queryByTestId('application-row-app-1')).toBeNull();
  });

  it('searches the pages that have not been scrolled to', async () => {
    server.use(
      http.get(`${API}/api/career/applications`, ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('before')
            ? { applications: [wishlistApplication], next: null }
            : { applications: [screeningApplication], next: 'cursor' },
        ),
      ),
    );
    renderScreen(<ApplicationsScreen />);
    await screen.findByTestId('application-row-app-1');
    expect(screen.queryByTestId('application-row-app-2')).toBeNull();
    type('applications-search', 'globex');
    expect(await screen.findByTestId('application-row-app-2')).toBeTruthy();
    type('applications-search', 'nobody');
    expect(await screen.findByText('No matches')).toBeTruthy();
  });

  it('offers a retry when a later page fails', async () => {
    server.use(
      http.get(`${API}/api/career/applications`, ({ request }) =>
        new URL(request.url).searchParams.get('before')
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ applications: [screeningApplication], next: 'cursor' }),
      ),
    );
    renderScreen(<ApplicationsScreen />);
    await screen.findByTestId('application-row-app-1');
    press('list-end');
    expect(await screen.findByTestId('applications-more-retry')).toBeTruthy();
    expect(screen.getByTestId('application-row-app-1')).toBeTruthy();
  });

  it('recovers from a failure, and starts an empty list', async () => {
    server.use(get('/api/career/applications', {}, 500));
    renderScreen(<ApplicationsScreen />);
    await screen.findByText('Applications unavailable');
    server.use(get('/api/career/applications', { applications: [], next: null }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('No applications');
    fireEvent.click(screen.getByText('Add'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/applications/new');
  });
});

describe('an application', () => {
  it('leads with where it stands and moves it on', async () => {
    renderScreen(<ApplicationScreen />);
    expect((await screen.findByTestId('application-hero')).textContent).toBe('Screening');
    const details = screen.getByTestId('application-details').textContent;
    for (const fact of ['London', '£120,000', '£90,000 – £130,000', 'jobs.acme.com']) {
      expect(details).toContain(fact);
    }
    expect(screen.getByTestId('application-offer-offer-1').textContent).toContain('£110,000');
    expect(screen.getByTestId('application-timeline').textContent).toContain('With Sam');
    press('application-next');
    expect(await sent('/applications/update')).toEqual({ data: { status: 'OFFER' }, id: 'app-1' });
  });

  it('opens the posting and the edit form', async () => {
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-link'));
    expect(mocks.openURL).toHaveBeenCalledWith(applicationDetail.jobPostingUrl);
    press('application-location');
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/applications/app-1/edit');
  });

  it('deletes only after confirming, then goes back', async () => {
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-menu'));
    press('application-menu-list-delete');
    expect(requests.some(({ call }) => call.endsWith('/delete'))).toBe(false);
    act(() => pressAlert('Delete'));
    expect(await sent('/applications/delete')).toEqual({ id: 'app-1' });
    await waitFor(() => expect(mocks.back).toHaveBeenCalled());
  });

  it('offers a retry on failure and a way back when it is gone', async () => {
    server.use(get('/api/career/applications/app-1', {}, 500));
    renderScreen(<ApplicationScreen />);
    await screen.findByText('Application unavailable');
    server.use(get('/api/career/applications/app-1', { application: null }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('Application not found');
    fireEvent.click(screen.getByText('Back'));
    expect(mocks.back).toHaveBeenCalled();
  });
});

describe('notes', () => {
  it('adds one, and keeps the words when saving fails', async () => {
    fail('/applications/app-1/notes/create');
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-note-add'));
    type('application-note-input', ' Panel on Friday ');
    press('application-note-save');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not save this note'));
    expect(screen.getByTestId('application-note-input')).toHaveProperty(
      'value',
      ' Panel on Friday ',
    );
    server.use(...applicationHandlers);
    press('application-note-save');
    expect(await sent('/applications/app-1/notes/create')).toEqual({ content: 'Panel on Friday' });
    await waitFor(() => expect(screen.queryByTestId('application-note-input')).toBeNull());
  });

  it('edits and deletes a dated note', async () => {
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-note-note-1'));
    type('application-note-input', 'Call went badly');
    press('application-note-save');
    expect(await sent('/applications/app-1/notes/update')).toEqual({
      content: 'Call went badly',
      id: 'note-1',
    });
    fireEvent.click(await screen.findByTestId('application-note-note-1'));
    press('application-note-delete');
    act(() => pressAlert('Delete'));
    expect(await sent('/applications/app-1/notes/delete')).toEqual({ id: 'note-1' });
  });

  it('edits the note kept on the application itself', async () => {
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-note-summary'));
    press('application-note-delete');
    act(() => pressAlert('Delete'));
    expect(await sent('/applications/update')).toEqual({ data: { notes: null }, id: 'app-1' });
  });

  it('retries notes on their own', async () => {
    server.use(get('/api/career/applications/app-1/notes', {}, 500));
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-notes-retry'));
    server.use(...applicationHandlers);
    fireEvent.click(await screen.findByTestId('application-notes-retry'));
    expect(await screen.findByTestId('application-note-note-1')).toBeTruthy();
  });
});

describe('files', () => {
  it('downloads a stored file to share and opens a saved link', async () => {
    mocks.download.mockResolvedValue({ status: 200, uri: 'file:///cache/My%20CV.pdf' });
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-file-file-1'));
    await waitFor(() =>
      expect(mocks.share).toHaveBeenCalledWith('file:///cache/My%20CV.pdf', {
        mimeType: 'application/pdf',
      }),
    );
    expect(mocks.download.mock.calls[0]?.[1]).toBe('file:///cache/My%20CV.pdf');
    press('application-file-file-2');
    await waitFor(() =>
      expect(mocks.openURL).toHaveBeenCalledWith('https://docs.example.com/letter'),
    );
  });

  it('says when a stored file is gone', async () => {
    mocks.download.mockResolvedValue({ status: 404, uri: '' });
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-file-file-1'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Could not open this file',
        'This file is no longer stored',
      ),
    );
    expect(mocks.share).not.toHaveBeenCalled();
  });

  it('uploads a picked file under its own name', async () => {
    server.use(pickedFile);
    mocks.pick.mockResolvedValue({
      assets: [{ mimeType: 'application/pdf', name: 'Offer letter.pdf', uri: `${API}/picked.pdf` }],
      canceled: false,
    });
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-file-add'));
    expect(await sent('/applications/app-1/files/create')).toEqual({
      fileName: 'Offer letter.pdf',
      fileType: 'application/pdf',
      fileUrl: 'https://storage.test/stored.pdf',
    });
  });

  it('deletes a file after confirming', async () => {
    renderScreen(<ApplicationScreen />);
    fireEvent.click(await screen.findByTestId('application-file-delete-file-1'));
    act(() => pressAlert('Delete'));
    expect(await sent('/applications/app-1/files/delete')).toEqual({ id: 'file-1' });
  });
});

describe('the form', () => {
  it('asks for what is missing, then saves and opens the application', async () => {
    renderScreen(<NewApplicationScreen />);
    press('application-save');
    expect(screen.getByText('Add a company')).toBeTruthy();
    type('application-company-input', 'Acme');
    press('application-save');
    expect(screen.getByText('Add a role')).toBeTruthy();
    type('application-title-input', 'Engineer');
    type('application-link-input', 'jobs.lever.co/acme');
    type('application-expected-input', '120k');
    type('application-posting-input', 'Build the thing');
    press('application-save');
    expect(await sent('/applications/create')).toEqual({
      appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      company: 'Acme',
      jobPostingUrl: 'https://jobs.lever.co/acme',
      location: null,
      postingText: 'Build the thing',
      salaryExpectation: 120000,
      source: null,
      status: 'APPLIED',
      title: 'Engineer',
    });
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith('/(protected)/career/applications/app-3'),
    );
    expect(alert).not.toHaveBeenCalled();
  });

  it('saves a company to the wishlist with no role or date', async () => {
    renderScreen(<NewApplicationScreen />);
    press('application-status-input');
    act(() => pickFromSheet('Wishlist'));
    type('application-company-input', 'Globex');
    press('application-save');
    expect(await sent('/applications/create')).toMatchObject({
      appliedAt: null,
      status: 'WISHLIST',
      title: 'Globex',
    });
  });

  it('opens the saved application when the posting is already tracked', async () => {
    server.use(
      http.post(`${API}/api/career/applications/create`, () =>
        HttpResponse.json(screeningApplication, { status: 200 }),
      ),
    );
    renderScreen(<NewApplicationScreen />);
    type('application-company-input', 'Acme');
    type('application-title-input', 'Engineer');
    press('application-save');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('You already saved this job'));
    expect(mocks.replace).toHaveBeenCalledWith('/(protected)/career/applications/app-1');
  });

  it('edits what is there, and keeps what was typed when saving fails', async () => {
    fail('/applications/update', 'Title is too long');
    renderScreen(<EditApplicationScreen />);
    await screen.findByTestId('application-title-input');
    type('application-title-input', 'Staff Engineer');
    press('application-save');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not save', 'Title is too long'));
    expect(screen.getByTestId('application-title-input')).toHaveProperty('value', 'Staff Engineer');
    server.use(...applicationHandlers);
    press('application-save');
    await waitFor(() => expect(mocks.back).toHaveBeenCalled());
    expect(await sent('/applications/update')).toMatchObject({
      data: { appliedAt: '2026-05-14', salaryExpectation: 120000, title: 'Staff Engineer' },
      id: 'app-1',
    });
  });
});
