// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentRole, pastRole, profile, project, skill } from '../../fixtures/career';
import { careerHandlers } from '../../mocks/career-api';
import { API, get, requests, server } from '../../mocks/places-api';

const mocks = vi.hoisted(() => {
  const params: { id?: string } = {};
  const leaving: { ask?: (event: { repeat: () => void }) => void; guarded: boolean } = {
    guarded: false,
  };
  return {
    alert: vi.fn(),
    back: vi.fn(),
    dismissTo: vi.fn(),
    leaving,
    openURL: vi.fn(),
    params,
    pick: vi.fn(),
    prompt: vi.fn(),
    push: vi.fn(),
    share: vi.fn(),
    sheet: vi.fn(),
  };
});

vi.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options: { headerRight?: () => React.ReactNode } }) => (
      <>{options.headerRight?.()}</>
    ),
  },
  useLocalSearchParams: () => mocks.params,
  usePreventRemove: (guarded: boolean, ask: (event: { repeat: () => void }) => void) => {
    mocks.leaving.guarded = guarded;
    mocks.leaving.ask = ask;
    return () => undefined;
  },
  useRouter: () => ({ back: mocks.back, dismissTo: mocks.dismissTo, push: mocks.push }),
}));
vi.mock('expo-linking', () => ({ openURL: mocks.openURL }));
vi.mock('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => (
    <img alt="" data-testid="career-photo-image" src={source.uri} />
  ),
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: mocks.pick }));
vi.mock('expo-file-system', () => ({
  File: class extends Blob {
    constructor(uri: string) {
      super([uri]);
    }
  },
}));
vi.mock('@expo/ui/community/datetime-picker', () => ({
  default: ({
    onValueChange,
    testID,
    value,
  }: {
    onValueChange: (event: null, date: Date) => void;
    testID: string;
    value: Date;
  }) => (
    <input
      data-testid={testID}
      onChange={(event) => onValueChange(null, new Date(`${event.target.value}T12:00:00`))}
      value={value.toDateString()}
    />
  ),
}));
vi.mock('react-native', () => {
  const Box = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  );
  return {
    ActionSheetIOS: { showActionSheetWithOptions: mocks.sheet },
    ActivityIndicator: () => <div data-testid="spinner" />,
    Alert: { alert: mocks.alert, prompt: mocks.prompt },
    FlatList: ({
      data,
      ListEmptyComponent,
      ListFooterComponent,
      ListHeaderComponent,
      onEndReached,
      refreshControl,
      renderItem,
      testID,
    }: {
      data: { id: string }[];
      ListEmptyComponent?: React.ReactNode;
      ListFooterComponent?: React.ReactNode;
      ListHeaderComponent?: React.ReactNode;
      onEndReached: () => void;
      refreshControl: React.ReactNode;
      renderItem: (row: { index: number; item: { id: string } }) => React.ReactNode;
      testID: string;
    }) => (
      <div data-testid={testID}>
        {refreshControl}
        {ListHeaderComponent}
        {data.length === 0
          ? ListEmptyComponent
          : data.map((item, index) => <div key={item.id}>{renderItem({ index, item })}</div>)}
        {ListFooterComponent}
        <button data-testid="reach-end" onClick={onEndReached} />
      </div>
    ),
    Pressable: ({
      accessibilityLabel,
      children,
      onPress,
      testID,
    }: {
      accessibilityLabel?: string;
      children: React.ReactNode;
      onPress: () => void;
      testID?: string;
    }) => (
      <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    RefreshControl: ({ onRefresh }: { onRefresh: () => void }) => (
      <button data-testid="refresh" onClick={onRefresh} />
    ),
    ScrollView: ({
      children,
      refreshControl,
      testID,
    }: {
      children?: React.ReactNode;
      refreshControl?: React.ReactNode;
      testID?: string;
    }) => (
      <div data-testid={testID}>
        {refreshControl}
        {children}
      </div>
    ),
    Share: { share: mocks.share },
    StyleSheet: { create: <T,>(styles: T) => styles, hairlineWidth: 1 },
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
vi.mock('~/components/theme', async () => ({
  ...(await import('../../mocks/theme')).themeModuleMock,
  hairline: 1,
}));
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/EmptyState', () => ({
  EmptyState: ({
    action,
    title,
  }: {
    action?: { label: string; onPress: () => void };
    title: string;
  }) => (
    <div>
      <h2>{title}</h2>
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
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
vi.mock('~/constants', () => ({ WEB_BASE_URL: 'https://web.test' }));
vi.mock('~/services/auth/auth-provider', () => ({
  useAuth: () => ({ currentUser: { email: 'ada@example.com', name: 'Ada Lovelace' } }),
}));

const { CareerScreen } = await import('~/components/career/CareerScreen');
const { BioScreen, ProfileScreen } = await import('~/components/career/ProfileScreen');
const { CertificationEditorScreen, EducationEditorScreen } =
  await import('~/components/career/ProfileEditors');
const { ProjectDetailScreen, ProjectEditorScreen, ProjectListScreen } =
  await import('~/components/career/ProjectScreens');
const { SkillEditorScreen, SkillListScreen } = await import('~/components/career/SkillScreens');
const { TestimonialEditorScreen, TestimonialListScreen } =
  await import('~/components/career/TestimonialScreens');
const { WorkDetailScreen, WorkEditorScreen, WorkListScreen } =
  await import('~/components/career/WorkScreens');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

beforeEach(() => {
  requests.length = 0;
  server.use(...careerHandlers);
  mocks.params.id = undefined;
  mocks.openURL.mockResolvedValue(true);
  mocks.share.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});

afterAll(() => server.close());

function show(Screen: React.ComponentType, id?: string) {
  mocks.params.id = id;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        <Screen />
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
const wasSent = (call: string) => requests.some((request) => request.call === call);

const press = async (testID: string) => fireEvent.click(await screen.findByTestId(testID));
const type = async (testID: string, value: string) =>
  fireEvent.change(await screen.findByTestId(testID), { target: { value } });
const text = async (testID: string) => (await screen.findByTestId(testID)).textContent;

/** Answers the last prompt as if its second button were pressed. */
const answer = (typed: string) => act(() => mocks.prompt.mock.lastCall?.[2][1].onPress(typed));
const confirm = () => act(() => mocks.alert.mock.lastCall?.[2][1].onPress());
const choose = (option: string) => {
  const [{ options }, pick] = mocks.sheet.mock.lastCall ?? [{ options: [] }, () => undefined];
  act(() => pick(options.indexOf(option)));
};

const fail = (method: 'patch' | 'post', path: string, message: string) =>
  http[method](`${API}${path}`, () => HttpResponse.json({ message }, { status: 400 }));

describe('CareerScreen', () => {
  it('leads with the current role and counts what is behind each row', async () => {
    show(CareerScreen);
    await waitFor(async () => expect(await text('career-now')).toBe('Programmer'));
    await waitFor(async () => expect(await text('career-open-work')).toContain('2'));
    expect(await text('career-open-profile')).toContain('Private');
    expect(screen.getByLabelText('Work, 2')).toBeTruthy();
    await press('career-open-applications');
    await press('career-open-work');
    expect(mocks.push.mock.calls.flat()).toEqual([
      '/(protected)/career/applications',
      '/(protected)/career/work',
    ]);
  });

  it('says when someone is between roles', async () => {
    server.use(
      get('/api/career/engagements', { engagements: [pastRole], nextCursor: null }),
      get('/api/career/profile/detail', { profile: { ...profile, availabilityStatus: true } }),
    );
    show(CareerScreen);
    await waitFor(async () => expect(await text('career-now')).toBe('Open to work'));
  });

  it('starts a private profile, keeping the rest of Career reachable', async () => {
    server.use(get('/api/career/profile/detail', { profile: null }));
    show(CareerScreen);
    await type('career-start-headline', ' Engineer ');
    expect(screen.getByTestId('career-open-applications')).toBeTruthy();
    expect(screen.queryByTestId('career-open-profile')).toBeNull();

    server.use(fail('patch', '/api/career/profile', 'Try later'));
    await press('career-start-create');
    expect(await screen.findByText('Not created. Try later')).toBeTruthy();
    expect(screen.getByTestId('career-start-headline')).toHaveProperty('value', ' Engineer ');

    server.use(...careerHandlers);
    requests.length = 0;
    await press('career-start-create');
    expect(await sent('PATCH /api/career/profile')).toEqual({
      email: 'ada@example.com',
      firstName: 'Ada',
      headline: 'Engineer',
      isPublic: false,
      lastName: 'Lovelace',
    });
    expect(await screen.findByTestId('career-open-profile')).toBeTruthy();
  });

  it('offers a retry when the profile cannot load', async () => {
    server.use(get('/api/career/profile/detail', {}, 500));
    show(CareerScreen);
    await screen.findByText('Career unavailable');
    server.use(...careerHandlers);
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('career-open-profile')).toBeTruthy();
  });
});

describe('ProfileScreen', () => {
  it('edits one value at a time and asks again with what was typed', async () => {
    show(ProfileScreen);
    await press('career-headline');
    expect(mocks.prompt.mock.lastCall?.[4]).toBe('Engineer');
    server.use(fail('patch', '/api/career/profile', 'Too long'));
    answer('Countess');
    await waitFor(() =>
      expect(mocks.alert).toHaveBeenCalledWith('Role not saved', 'Too long', expect.anything()),
    );
    confirm();
    expect(mocks.prompt.mock.lastCall?.[4]).toBe('Countess');
    server.use(...careerHandlers);
    answer('Countess');
    await waitFor(async () => expect(await text('career-headline')).toContain('Countess'));
  });

  it('clears a value with an empty answer but never the name', async () => {
    show(ProfileScreen);
    await press('career-location');
    answer(' ');
    expect(await sent('PATCH /api/career/profile')).toEqual({ location: null });
    requests.length = 0;
    await press('career-name');
    answer('');
    expect(await sent('PATCH /api/career/profile')).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
  });

  it('asks for a link before publishing, then shares it', async () => {
    show(ProfileScreen);
    await press('career-public');
    expect(mocks.prompt.mock.lastCall?.[4]).toBe('ada-lovelace');
    expect(wasSent('PATCH /api/career/profile')).toBe(false);
    answer('a');
    expect(mocks.alert).toHaveBeenCalledOnce();
    answer('Ada L');
    expect(await sent('PATCH /api/career/profile')).toEqual({ isPublic: true, slug: 'ada-l' });
    await press('career-share');
    expect(mocks.share).toHaveBeenCalledWith({ url: 'https://web.test/p/ada-l' });
    await press('career-view-page');
    expect(mocks.openURL).toHaveBeenCalledWith('https://web.test/p/ada-l');
  });

  it('says when a link is taken and offers it for changing', async () => {
    server.use(
      get('/api/career/profile/detail', { profile: { ...profile, isPublic: true, slug: 'ada' } }),
      fail('patch', '/api/career/profile', 'That profile URL is already taken.'),
    );
    show(ProfileScreen);
    await press('career-slug');
    answer('grace');
    await waitFor(() =>
      expect(mocks.alert).toHaveBeenCalledWith(
        'Link not saved',
        'That profile URL is already taken.',
        expect.anything(),
      ),
    );
    confirm();
    expect(mocks.prompt.mock.lastCall?.[4]).toBe('grace');
  });

  it('switches availability straight away', async () => {
    show(ProfileScreen);
    await press('career-open-to-work');
    expect(await sent('PATCH /api/career/profile')).toEqual({ availabilityStatus: true });
    await waitFor(() =>
      expect(screen.getByTestId('career-open-to-work')).toHaveProperty('checked', true),
    );
  });

  it('uploads a chosen photo and shows it', async () => {
    const append = vi.spyOn(FormData.prototype, 'append');
    mocks.pick.mockResolvedValue({ assets: [{ uri: 'file:///ada.jpg' }], canceled: false });
    show(ProfileScreen);
    await press('career-photo');
    await sent('POST /api/career/profile/image');
    expect(append).toHaveBeenCalledWith('image', expect.any(Blob));
    expect(await screen.findByTestId('career-photo-image')).toHaveProperty(
      'src',
      'https://images.test/ada.jpg',
    );
  });

  it('keeps only the username of a pasted link and leaves other links alone', async () => {
    show(ProfileScreen);
    await press('career-link-github');
    answer('not a name');
    expect(mocks.alert).toHaveBeenCalledWith(
      'Check your GitHub username',
      undefined,
      expect.anything(),
    );
    answer('https://github.com/ada');
    expect(await sent('POST /api/career/social-links/save')).toEqual({ github: 'ada' });
    await waitFor(async () => expect(await text('career-link-github')).toContain('ada'));
  });

  it('shows education and certifications, each with its own retry', async () => {
    server.use(get('/api/career/education', {}, 500));
    show(ProfileScreen);
    expect(await text('career-certification-certification-1')).toContain(
      'Royal Society · May 2021',
    );
    await screen.findByText('Education unavailable');
    server.use(...careerHandlers);
    fireEvent.click(screen.getByText('Try again'));
    await press('career-education-education-1');
    await press('career-certification-add');
    expect(mocks.push.mock.calls.flat()).toEqual([
      '/(protected)/career/profile/education?id=education-1',
      '/(protected)/career/profile/certification',
    ]);
  });
});

describe('editors', () => {
  it('saves a bio, then closes without asking about changes', async () => {
    show(BioScreen);
    await press('career-bio-editor-save');
    expect(mocks.leaving.guarded).toBe(false);
    await type('career-bio-input', 'Poetical science.');
    expect(mocks.leaving.guarded).toBe(true);
    await press('career-bio-editor-save');
    await waitFor(() => expect(mocks.back).toHaveBeenCalledOnce());
    expect(mocks.leaving.guarded).toBe(false);
    expect(requests.at(-1)?.body).toEqual({ summary: 'Poetical science.' });
  });

  it('asks before discarding, and stays open when a save fails', async () => {
    server.use(fail('post', '/api/career/education/create', 'Try later'));
    show(EducationEditorScreen);
    await type('career-education-school', 'De Morgan');
    await press('career-education-editor-save');
    await waitFor(() => expect(mocks.alert).toHaveBeenCalledWith('Not saved', 'Try later'));
    expect(screen.getByTestId('career-education-school')).toHaveProperty('value', 'De Morgan');
    expect(mocks.back).not.toHaveBeenCalled();

    const repeat = vi.fn();
    act(() => mocks.leaving.ask?.({ repeat }));
    expect(repeat).not.toHaveBeenCalled();
    confirm();
    expect(repeat).toHaveBeenCalledOnce();
    expect(mocks.leaving.guarded).toBe(false);
  });

  it('changes and deletes education', async () => {
    show(EducationEditorScreen, 'education-1');
    await type('career-education-degree', '');
    await press('career-education-editor-save');
    expect(await sent('POST /api/career/education/update')).toEqual({
      data: {
        degree: null,
        endDate: null,
        fieldOfStudy: 'Mathematics',
        school: 'De Morgan',
        startDate: '2018-09-01',
      },
      id: 'education-1',
    });
    await press('career-education-editor-delete');
    expect(wasSent('POST /api/career/education/delete')).toBe(false);
    confirm();
    expect(await sent('POST /api/career/education/delete')).toEqual({ id: 'education-1' });
  });

  it('needs both a name and an issuer for a certification', async () => {
    show(CertificationEditorScreen);
    await type('career-certification-name', 'Fellowship');
    await press('career-certification-editor-save');
    expect(wasSent('POST /api/career/certifications/create')).toBe(false);
    await type('career-certification-issuer', 'Royal Society');
    await press('career-certification-editor-save');
    expect(await sent('POST /api/career/certifications/create')).toEqual({
      expirationDate: null,
      issueDate: null,
      issuingOrganization: 'Royal Society',
      name: 'Fellowship',
    });
  });

  it('says so when a record is gone', async () => {
    show(CertificationEditorScreen, 'missing');
    expect(await screen.findByText('Certification unavailable')).toBeTruthy();
  });
});

describe('work', () => {
  it('leads with time worked and opens a role', async () => {
    server.use(get('/api/career/engagements', { engagements: [pastRole], nextCursor: null }));
    show(WorkListScreen);
    expect(await text('career-experience')).toBe('2 years');
    expect(await text('career-work-work-2')).toContain('Royal Society · Jan 2022 – Dec 2023');
    await press('career-work-work-2');
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/work/work-2');
  });

  it('loads the next page at the end and offers it again after a failure', async () => {
    let failing = true;
    server.use(
      http.get(`${API}/api/career/engagements`, ({ request }) => {
        if (new URL(request.url).searchParams.get('cursor') !== 'page-2') {
          return HttpResponse.json({ engagements: [currentRole], nextCursor: 'page-2' });
        }
        return failing
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ engagements: [pastRole], nextCursor: null });
      }),
    );
    show(WorkListScreen);
    await screen.findByTestId('career-work-work-1');
    expect(screen.queryByTestId('career-experience')).toBeNull();
    await press('reach-end');
    await screen.findByTestId('career-work-list-more');
    failing = false;
    await press('career-work-list-more');
    expect(await screen.findByTestId('career-work-work-2')).toBeTruthy();
  });

  it('shows empty and failed lists', async () => {
    server.use(get('/api/career/engagements', {}, 500));
    show(WorkListScreen);
    await screen.findByText('Work unavailable');
    server.use(get('/api/career/engagements', { engagements: [], nextCursor: null }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('No roles yet');
    fireEvent.click(screen.getByText('Add role'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/work/edit');
  });

  it('shows a role and calls its contact', async () => {
    show(WorkDetailScreen, 'work-1');
    expect(await text('career-work-pay')).toBe('Salary£120,000 – £150,000');
    await press('career-work-call');
    await press('career-work-url');
    expect(mocks.openURL.mock.calls.flat()).toEqual(['tel:+442079460000', 'https://engines.test']);
  });

  it('adds a current role without an end date', async () => {
    show(WorkEditorScreen);
    await type('career-work-title', 'Programmer');
    await type('career-work-company', 'Engines');
    await press('career-work-kind');
    choose('Contract');
    await press('career-work-start');
    await type('career-work-start', '2024-03-01');
    await press('career-work-end');
    await press('career-work-current');
    expect(screen.queryByTestId('career-work-end')).toBeNull();
    await press('career-work-more');
    await type('career-work-salary-low', '120,000');
    await type('career-work-website', 'engines.test');
    await press('career-work-editor-save');
    expect(await sent('POST /api/career/engagements/create')).toMatchObject({
      company: 'Engines',
      currency: 'USD',
      endDate: null,
      isCurrent: true,
      kind: 'CONTRACT',
      salaryHigh: null,
      salaryLow: 12_000_000,
      startDate: '2024-03-01',
      title: 'Programmer',
      url: 'https://engines.test',
    });
    await waitFor(() => expect(mocks.back).toHaveBeenCalledOnce());
  });

  it('moves the end along when the start passes it', async () => {
    server.use(get('/api/career/engagements/work-2', pastRole));
    show(WorkEditorScreen, 'work-2');
    await type('career-work-start', '2024-06-01');
    await press('career-work-editor-save');
    expect(await sent('POST /api/career/engagements/update')).toMatchObject({
      data: { endDate: '2024-06-01', startDate: '2024-06-01' },
      id: 'work-2',
    });
  });

  it('goes back past the detail screen after deleting', async () => {
    show(WorkEditorScreen, 'work-1');
    await press('career-work-editor-delete');
    confirm();
    expect(await sent('POST /api/career/engagements/delete')).toEqual({ id: 'work-1' });
    await waitFor(() => expect(mocks.dismissTo).toHaveBeenCalledWith('/(protected)/career/work'));
  });
});

describe('projects', () => {
  it('lists projects with their status', async () => {
    show(ProjectListScreen);
    expect(await text('career-project-project-1')).toBe('Note GA programIn progress');
  });

  it('changes status from the detail screen and opens linked work', async () => {
    show(ProjectDetailScreen, 'project-1');
    await press('career-project-status');
    choose('Done');
    expect(await sent('POST /api/career/projects/update')).toEqual({
      data: { status: 'DONE' },
      id: 'project-1',
    });
    await waitFor(async () => expect(await text('career-project-status')).toContain('Done'));
    await press('career-project-work-work-1');
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/career/work/work-1');
    await press('career-project-live');
    expect(mocks.openURL).toHaveBeenCalledWith('https://note-g.test');
  });

  it('links and unlinks roles, offering only the ones left', async () => {
    show(ProjectEditorScreen, 'project-1');
    await press('career-project-link-work');
    await waitFor(() => expect(mocks.sheet).toHaveBeenCalled());
    expect(mocks.sheet.mock.lastCall?.[0].options).toEqual(['Translator, Royal Society', 'Cancel']);
    choose('Translator, Royal Society');
    await press('career-project-unlink-work-1');
    await type('career-project-technologies', 'Cards, Steam');
    await press('career-project-editor-save');
    expect(await sent('POST /api/career/projects/update')).toMatchObject({
      data: { engagementIds: ['work-2'], technologies: ['Cards', 'Steam'], title: 'Note G' },
      id: 'project-1',
    });
  });

  it('adds a project with only a title', async () => {
    show(ProjectEditorScreen);
    await type('career-project-title', 'Flyer');
    await press('career-project-editor-save');
    expect(await sent('POST /api/career/projects/create')).toMatchObject({
      engagementIds: [],
      liveUrl: null,
      status: 'BACKLOG',
      technologies: [],
      title: 'Flyer',
    });
  });

  it('retries a project that did not load', async () => {
    server.use(get('/api/career/projects/project-1', {}, 404));
    show(ProjectDetailScreen, 'project-1');
    await screen.findByText('Project unavailable');
    server.use(get('/api/career/projects/project-1', project));
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('career-project-detail')).toBeTruthy();
  });
});

describe('skills', () => {
  it('adds a skill from a prompt and asks again when it fails', async () => {
    show(SkillListScreen);
    expect(await text('career-skill-skill-1')).toBe('MathematicsTechnicalExpert');
    await press('career-skill-add');
    answer('');
    expect(wasSent('POST /api/career/skills/create')).toBe(false);
    server.use(fail('post', '/api/career/skills/create', 'Try later'));
    answer('Poetry');
    expect(await sent('POST /api/career/skills/create')).toEqual({ name: 'Poetry' });
    await waitFor(() => expect(mocks.alert).toHaveBeenCalledOnce());
    confirm();
    expect(mocks.prompt.mock.lastCall?.[4]).toBe('Poetry');
  });

  it('sets a level by band, and clears it when tapped again', async () => {
    show(SkillEditorScreen, 'skill-1');
    await press('career-skill-level-proficient');
    await press('career-skill-category');
    choose('New category');
    answer('Science');
    await type('career-skill-years', '12 years');
    await press('career-skill-editor-save');
    expect(await sent('POST /api/career/skills/update')).toEqual({
      data: { category: 'Science', level: 70, name: 'Mathematics', yearsOfExperience: 12 },
      id: 'skill-1',
    });
    requests.length = 0;
    await press('career-skill-level-proficient');
    await press('career-skill-editor-save');
    expect(await sent('POST /api/career/skills/update')).toMatchObject({ data: { level: null } });
  });

  it('deletes a skill after confirming', async () => {
    server.use(get('/api/career/skills', { nextCursor: null, skills: [skill] }));
    show(SkillEditorScreen, 'skill-1');
    await press('career-skill-editor-delete');
    confirm();
    expect(await sent('POST /api/career/skills/delete')).toEqual({ id: 'skill-1' });
    await waitFor(() => expect(mocks.back).toHaveBeenCalledOnce());
  });
});

describe('testimonials', () => {
  it('shows the whole quote and who said it', async () => {
    show(TestimonialListScreen);
    expect(await text('career-testimonial-testimonial-1')).toBe(
      'The enchantress of number.Charles Babbage · Fellow at Royal Society',
    );
    await press('refresh');
    await waitFor(() =>
      expect(requests.filter(({ call }) => call === 'GET /api/career/testimonials')).toHaveLength(
        2,
      ),
    );
  });

  it('adds one, and edits one', async () => {
    show(TestimonialEditorScreen);
    await type('career-testimonial-content', 'Brilliant.');
    await type('career-testimonial-name', 'Mary');
    await press('career-testimonial-editor-save');
    expect(await sent('POST /api/career/testimonials/create')).toEqual({
      company: null,
      content: 'Brilliant.',
      linkedinUrl: null,
      name: 'Mary',
      title: null,
    });
    cleanup();
    show(TestimonialEditorScreen, 'testimonial-1');
    await type('career-testimonial-title', 'Inventor');
    await press('career-testimonial-editor-save');
    expect(await sent('POST /api/career/testimonials/update')).toMatchObject({
      data: { title: 'Inventor' },
      id: 'testimonial-1',
    });
  });
});
