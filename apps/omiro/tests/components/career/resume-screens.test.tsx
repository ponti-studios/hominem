// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { applicationDetail } from '../../fixtures/career-applications';
import {
  analysisStream,
  applicationHandlers,
  pickedFile,
} from '../../mocks/career-applications-api';
import { API, get, requests, server } from '../../mocks/places-api';
import { alert, pickFromSheet, pressAlert } from '../../mocks/screen';

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  copy: vi.fn(),
  markdown: vi.fn(),
  openURL: vi.fn(),
  pdf: vi.fn(),
  pick: vi.fn(),
  push: vi.fn(),
}));

vi.mock('expo-router', async () => ({
  Stack: (await import('../../mocks/screen')).StackMock,
  useLocalSearchParams: () => ({ id: 'app-1' }),
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));
vi.mock('expo-linking', () => ({ openURL: mocks.openURL }));
vi.mock('expo-clipboard', () => ({ setStringAsync: mocks.copy }));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: {},
  notificationAsync: vi.fn(),
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mocks.pick }));
vi.mock('react-native-markdown-display', () => ({
  default: ({ children }: { children: string }) => <div data-testid="markdown">{children}</div>,
}));
vi.mock('~/services/chat/export-chat', () => ({ shareMarkdownFile: mocks.markdown }));
vi.mock('~/services/system/note-pdf', () => ({
  pdfFileName: (name: string) => name,
  shareDocumentAsPdf: mocks.pdf,
}));
vi.mock('@expo/ui/community/datetime-picker', () => ({ default: () => null }));
vi.mock('react-native', async () => (await import('../../mocks/screen')).reactNativeMock);
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/shimmer-progress-bar', () => ({ ShimmerProgressBar: () => null }));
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
  '~/components/ui/EmptyState',
  async () => (await import('../../mocks/screen')).emptyStateMock,
);

const { TailoredResumeScreen } = await import('~/components/career/TailoredResumeScreen');
const { ResumeImportScreen } = await import('~/components/career/ResumeImportScreen');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  server.use(...applicationHandlers);
  for (const share of [mocks.copy, mocks.markdown, mocks.pdf]) {
    share.mockResolvedValue(undefined);
  }
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

const newClient = () =>
  new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });

function renderScreen(element: ReactElement, queryClient = newClient()) {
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
const withApplication = (changes: Partial<typeof applicationDetail>) =>
  server.use(
    get('/api/career/applications/app-1', { application: { ...applicationDetail, ...changes } }),
  );
const refuseSave = () =>
  server.use(
    http.post(`${API}/api/career/applications/update`, () =>
      HttpResponse.json({ message: 'No luck' }, { status: 500 }),
    ),
  );

describe('tailored résumé', () => {
  it('asks for a posting before it can write one', async () => {
    withApplication({ postingText: null });
    renderScreen(<TailoredResumeScreen />);
    fireEvent.click(await screen.findByText('Add posting'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/applications/app-1/edit');
  });

  it('writes one for the posting and saves it', async () => {
    renderScreen(<TailoredResumeScreen />);
    fireEvent.click(await screen.findByTestId('resume-format'));
    act(() => pickFromSheet('Technical'));
    fireEvent.change(screen.getByTestId('resume-focus'), {
      target: { value: 'Leadership, , Go ' },
    });
    withApplication({ resumeUrl: '# Sam Lee' });
    press('resume-write');
    expect(await sent('/resume/customize')).toEqual({
      focusAreas: ['Leadership', 'Go'],
      job_posting: applicationDetail.postingText,
      resumeFormat: 'technical',
      targetLength: 'standard',
    });
    expect(await sent('/applications/update')).toEqual({
      data: { resumeUrl: '# Sam Lee' },
      id: 'app-1',
    });
    expect((await screen.findByTestId('markdown')).textContent).toBe('# Sam Lee');
    expect(screen.getByText('TypeScript')).toBeTruthy();
  });

  it('keeps the written text when it could not be saved', async () => {
    refuseSave();
    renderScreen(<TailoredResumeScreen />);
    fireEvent.click(await screen.findByTestId('resume-write'));
    expect(await screen.findByTestId('resume-text')).toHaveProperty('value', '# Sam Lee');
    expect(screen.getByText('Not saved. Try again.')).toBeTruthy();
    server.use(...applicationHandlers);
    withApplication({ resumeUrl: '# Sam Lee' });
    press('resume-save');
    expect(await screen.findByTestId('resume-view')).toBeTruthy();
  });

  it('says why it could not be written', async () => {
    server.use(
      http.post(`${API}/api/career/resume/customize`, () =>
        HttpResponse.json({ message: 'No portfolio found.' }, { status: 400 }),
      ),
    );
    renderScreen(<TailoredResumeScreen />);
    fireEvent.click(await screen.findByTestId('resume-write'));
    expect(await screen.findByText('No portfolio found.')).toBeTruthy();
  });

  it('edits, shares, and replaces a saved one only after asking', async () => {
    withApplication({ resumeUrl: '# Old' });
    renderScreen(<TailoredResumeScreen />);
    await screen.findByTestId('resume-view');
    press('resume-share');
    act(() => pickFromSheet('PDF'));
    expect(mocks.pdf).toHaveBeenCalledWith('Acme Platform Engineer résumé', '# Old');
    act(() => pickFromSheet('Markdown'));
    expect(mocks.markdown).toHaveBeenCalledWith('Acme Platform Engineer résumé.md', '# Old');
    act(() => pickFromSheet('Copy'));
    expect(mocks.copy).toHaveBeenCalledWith('# Old');

    press('resume-edit');
    fireEvent.change(screen.getByTestId('resume-text'), { target: { value: '# New' } });
    press('resume-save');
    expect(await sent('/applications/update')).toMatchObject({ data: { resumeUrl: '# New' } });

    fireEvent.click(await screen.findByTestId('resume-rewrite'));
    press('resume-write');
    expect(requests.some(({ call }) => call.endsWith('/customize'))).toBe(false);
    act(() => pressAlert('Replace'));
    await sent('/resume/customize');
  });

  it('opens a résumé that was saved as a link', async () => {
    mocks.openURL.mockResolvedValue(true);
    withApplication({ resumeUrl: 'https://example.com/cv.pdf' });
    renderScreen(<TailoredResumeScreen />);
    fireEvent.click(await screen.findByTestId('resume-open-link'));
    expect(mocks.openURL).toHaveBeenCalledWith('https://example.com/cv.pdf');
    expect(screen.queryByTestId('resume-share')).toBeNull();
  });
});

const reading = {
  jobId: 'job-1',
  label: 'Reading your PDF…',
  percent: 20,
  stage: 'pdf-extraction',
};
const done = {
  diff: {
    listChanges: [
      { group: 'skills', key: 'skill:0', payload: {}, summary: 'Go — level 70' },
      { group: 'workExperience', key: 'work:0', payload: {}, summary: 'Engineer at Acme' },
    ],
    portfolioSlugProposed: 'sam-lee',
    scalarChanges: [
      { current: 'Dev', field: 'headline', group: 'basics', label: 'Job title', proposed: 'Lead' },
      { current: null, field: 'openToRemote', group: 'basics', label: 'Remote', proposed: true },
    ],
  },
  jobId: 'job-1',
  label: 'Ready to review',
  percent: 100,
  stage: 'done',
};

describe('résumé import', () => {
  const startFromUpload = async () =>
    fireEvent.click(await screen.findByTestId('resume-document-doc-1'));

  it('reviews the proposed changes and applies only the chosen ones', async () => {
    server.use(analysisStream([reading, done]));
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    expect((await screen.findByTestId('resume-change-count')).textContent).toBe('4 changes');
    expect(screen.getByTestId('resume-change-basics.headline').textContent).toBe(
      'Job titleLeadDev',
    );
    press('resume-change-basics.openToRemote');
    press('resume-change-skill:0');
    press('resume-apply');
    expect(await sent('/resume/import')).toEqual({
      jobId: 'job-1',
      listKeys: ['work:0'],
      scalarKeys: ['basics.headline'],
    });
    await waitFor(() => expect(mocks.back).toHaveBeenCalled());
  });

  it('keeps the review when applying fails', async () => {
    server.use(
      analysisStream([done]),
      http.post(`${API}/api/career/resume/import`, () =>
        HttpResponse.json({ message: 'Resume analysis job not found.' }, { status: 400 }),
      ),
    );
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    await screen.findByTestId('resume-change-count');
    press('resume-change-skill:0');
    press('resume-apply');
    await screen.findByText('Resume analysis job not found.');
    expect(screen.getByTestId('resume-change-count').textContent).toBe('3 changes');
    expect(mocks.back).not.toHaveBeenCalled();
  });

  it('shows progress, and picks the same analysis up after leaving', async () => {
    server.use(analysisStream([reading], { open: true }));
    const queryClient = newClient();
    const { unmount } = renderScreen(<ResumeImportScreen />, queryClient);
    await startFromUpload();
    await screen.findByText('Reading your PDF…');
    unmount();
    server.use(analysisStream([done]));
    renderScreen(<ResumeImportScreen />, queryClient);
    expect(await screen.findByTestId('resume-review')).toBeTruthy();
  });

  it('reconnects when the stream drops', async () => {
    server.use(analysisStream([reading]));
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    await screen.findByText('Connection lost');
    server.use(analysisStream([done]));
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('resume-review')).toBeTruthy();
  });

  it('explains a failed analysis and starts over', async () => {
    server.use(
      analysisStream([
        { ...reading, error: true, errorMessage: 'This PDF did not contain readable text.' },
      ]),
    );
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    await screen.findByText('This PDF did not contain readable text.');
    fireEvent.click(screen.getByText('Start over'));
    expect(await screen.findByTestId('resume-choose')).toBeTruthy();
  });

  it('says when a résumé has nothing new', async () => {
    server.use(analysisStream([{ ...done, diff: { listChanges: [], scalarChanges: [] } }]));
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    expect(await screen.findByText('Nothing new')).toBeTruthy();
  });

  it('builds the profile outright for someone who has none', async () => {
    server.use(
      get('/api/career/profile', { profile: null }),
      http.post(`${API}/api/career/resume/convert`, () => HttpResponse.json({ saved: true })),
    );
    server.use(pickedFile);
    mocks.pick.mockResolvedValue({
      assets: [{ mimeType: 'application/pdf', name: 'CV.pdf', uri: `${API}/picked.pdf` }],
      canceled: false,
    });
    renderScreen(<ResumeImportScreen />);
    await screen.findByTestId('resume-documents');
    press('resume-choose');
    await waitFor(() => expect(mocks.back).toHaveBeenCalled());
    expect(requests.some(({ call }) => call.endsWith('/resume/analyze'))).toBe(false);
  });

  it('shows the reason an upload was refused', async () => {
    server.use(
      http.post(`${API}/api/career/resume/analyze`, () =>
        HttpResponse.json({ error: 'That file was not found.' }, { status: 404 }),
      ),
    );
    renderScreen(<ResumeImportScreen />);
    await startFromUpload();
    expect(await screen.findByText('That file was not found.')).toBeTruthy();
  });

  it('lists only PDFs and deletes one after confirming', async () => {
    renderScreen(<ResumeImportScreen />);
    fireEvent.click(await screen.findByTestId('resume-document-delete-doc-1'));
    expect(requests.some(({ call }) => call.startsWith('DELETE'))).toBe(false);
    act(() => pressAlert('Delete'));
    await waitFor(() =>
      expect(requests.some(({ call }) => call === 'DELETE /api/career/documents/doc-1')).toBe(true),
    );
    expect(alert).toHaveBeenCalledOnce();
  });
});
