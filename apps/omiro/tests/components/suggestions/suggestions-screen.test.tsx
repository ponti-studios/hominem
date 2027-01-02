// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SuggestionAction } from '~/services/proactivity/proactivity-schema';

import { overview, suggestionAction, TRIGGER_ID } from '../../fixtures/suggestions';
import { API, get, requests, server } from '../../mocks/api-server';
import { dialogs } from '../../mocks/react-native';

const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  push: vi.fn(),
  tasks: { get: vi.fn(), sync: vi.fn(), update: vi.fn() },
}));

vi.mock('react-native', async () => (await import('../../mocks/react-native')).reactNativeMock());
vi.mock(
  'react-native-reanimated',
  async () => (await import('../../mocks/react-native')).reanimatedMock,
);
vi.mock('~/components/theme/motion', () => ({ transition: {} }));
vi.mock('expo-router', async () => ({
  Stack: { Screen: (await import('../../mocks/react-native')).StackScreenMock },
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: {},
  notificationAsync: async () => undefined,
}));
vi.mock(
  '@expo/ui/community/datetime-picker',
  async () => (await import('../../mocks/react-native')).dateTimePickerMock,
);
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/react-native')).textFieldMock,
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
      {title}
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
}));
vi.mock('~/components/ui/action-menu', () => ({
  ActionMenu: ({
    sections,
    visible,
  }: {
    sections: { items: { key: string; onPress: () => void }[] }[];
    visible: boolean;
  }) =>
    visible
      ? sections.flatMap(({ items }) =>
          items.map(({ key, onPress }) => (
            <button data-testid={`menu-${key}`} key={key} onClick={onPress}>
              {key}
            </button>
          )),
        )
      : null,
}));
vi.mock('~/services/tasks/task-service-instance', () => ({ getTaskService: () => mocks.tasks }));

const { SuggestionsScreen } = await import('~/components/suggestions/SuggestionsScreen');
const { FindingsScreen } = await import('~/components/suggestions/FindingsScreen');
const { FindingScreen } = await import('~/components/suggestions/FindingScreen');

let current = overview;

const answer = (action: Partial<SuggestionAction>) =>
  http.post(`${API}/api/proactivity/actions`, () => {
    const applied = suggestionAction({ appliedAt: new Date().toISOString(), ...action });
    current = { ...current, actions: [...current.actions, applied] };
    return HttpResponse.json(applied);
  });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  current = overview;
  requests.length = 0;
  mocks.tasks.sync.mockResolvedValue(null);
  mocks.tasks.get.mockReturnValue({ id: 'task-1', title: 'Cancel one subscription' });
  server.use(
    http.get(`${API}/api/proactivity/overview`, () => HttpResponse.json(current)),
    http.post(`${API}/api/proactivity/actions/:id/undo`, ({ params }) => {
      const undone = current.actions.find((action) => action.id === params.id);
      if (!undone) {
        return HttpResponse.json({ message: 'Not found' }, { status: 404 });
      }
      current = { ...current, actions: current.actions.filter((action) => action !== undone) };
      return HttpResponse.json({ ...undone, status: 'undone' });
    }),
  );
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function show(element: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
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

describe('SuggestionsScreen', () => {
  it('puts one suggestion forward with its task and charges, and the rest below', async () => {
    show(<SuggestionsScreen />);
    expect(await screen.findByText('You are £957 short this month')).toBeTruthy();
    expect(screen.getByTestId('suggestion-task-title')).toHaveProperty(
      'value',
      'Cancel one subscription',
    );
    expect(screen.getByText('£1,102.15')).toBeTruthy();
    fireEvent.click(screen.getByTestId('suggestion-row-goal-role'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/suggestions/goal-role');
    expect(screen.getByTestId('suggestion-row-goal-runway')).toBeTruthy();
    expect(screen.queryByText('Learn to sail')).toBeNull();
  });

  it('adds the task as suggested, moves on to the next one and can undo it', async () => {
    server.use(answer({}));
    show(<SuggestionsScreen />);
    fireEvent.click(await screen.findByTestId('suggestion-accept'));
    expect(await sent('POST /api/proactivity/actions')).toEqual({
      goalId: 'goal-budget',
      kind: 'task.create',
      triggerId: TRIGGER_ID,
    });
    expect(await screen.findByText('Task added')).toBeTruthy();
    expect(screen.getByTestId('suggestion-task-title')).toHaveProperty(
      'value',
      'Apply to three roles',
    );
    expect(mocks.tasks.sync).toHaveBeenCalled();
    expect(mocks.tasks.update).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('suggestion-undo-goal-budget'));
    await sent('POST /api/proactivity/actions/action-1/undo');
    expect(await screen.findByText('You are £957 short this month')).toBeTruthy();
  });

  it('carries edits over to the task it added', async () => {
    server.use(answer({}));
    show(<SuggestionsScreen />);
    fireEvent.change(await screen.findByTestId('suggestion-task-title'), {
      target: { value: 'Cancel the gym' },
    });
    fireEvent.click(screen.getByTestId('suggestion-task-due-clear'));
    fireEvent.click(screen.getByTestId('suggestion-accept'));
    await waitFor(() =>
      expect(mocks.tasks.update).toHaveBeenCalledWith('task-1', {
        dueAt: null,
        title: 'Cancel the gym',
      }),
    );
    expect(dialogs.alert).not.toHaveBeenCalled();
  });

  it('says so when the task was added without the edits', async () => {
    mocks.tasks.get.mockReturnValue(null);
    server.use(answer({}));
    show(<SuggestionsScreen />);
    fireEvent.change(await screen.findByTestId('suggestion-task-title'), {
      target: { value: 'Cancel the gym' },
    });
    fireEvent.click(screen.getByTestId('suggestion-accept'));
    await waitFor(() => expect(dialogs.alert).toHaveBeenCalledOnce());
    expect(mocks.tasks.update).not.toHaveBeenCalled();
  });

  it('snoozes, clearing a snooze that ran out first', async () => {
    current = {
      ...overview,
      actions: [
        suggestionAction({
          id: 'old-snooze',
          kind: 'finding.snooze',
          taskId: null,
          until: '2027-01-01T12:00:00.000Z',
        }),
      ],
    };
    server.use(answer({ kind: 'finding.snooze', taskId: null, until: '2099-01-05T12:00:00.000Z' }));
    show(<SuggestionsScreen />);
    fireEvent.click(await screen.findByTestId('suggestion-snooze'));
    expect(await sent('POST /api/proactivity/actions')).toMatchObject({ kind: 'finding.snooze' });
    expect(requests.map(({ call }) => call)).toContain(
      'POST /api/proactivity/actions/old-snooze/undo',
    );
    expect(await screen.findByText('Snoozed until Jan 5')).toBeTruthy();
  });

  it('keeps the edited task when adding it fails', async () => {
    server.use(
      http.post(`${API}/api/proactivity/actions`, () =>
        HttpResponse.json({ message: 'Try later' }, { status: 503 }),
      ),
    );
    show(<SuggestionsScreen />);
    fireEvent.change(await screen.findByTestId('suggestion-task-title'), {
      target: { value: 'Cancel the gym' },
    });
    fireEvent.click(screen.getByTestId('suggestion-accept'));
    await waitFor(() => expect(dialogs.alert).toHaveBeenCalledWith('Could not save', 'Try later'));
    expect(screen.getByTestId('suggestion-task-title')).toHaveProperty('value', 'Cancel the gym');
  });

  it('runs the first check', async () => {
    current = { ...overview, lastRun: null };
    server.use(
      http.post(`${API}/api/proactivity/run`, () => {
        current = overview;
        return HttpResponse.json(overview.lastRun);
      }),
    );
    show(<SuggestionsScreen />);
    fireEvent.click(await screen.findByTestId('suggestions-check'));
    expect(await screen.findByText('You are £957 short this month')).toBeTruthy();
  });

  it('opens findings and checks again from its one button', async () => {
    server.use(
      http.post(`${API}/api/proactivity/run`, () =>
        HttpResponse.json({ message: 'Too many checks' }, { status: 429 }),
      ),
    );
    show(<SuggestionsScreen />);
    fireEvent.click(await screen.findByTestId('suggestions-menu'));
    fireEvent.click(screen.getByTestId('menu-findings'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/suggestions/findings');
    fireEvent.click(screen.getByTestId('menu-check'));
    await waitFor(() =>
      expect(dialogs.alert).toHaveBeenCalledWith('Could not check your goals', 'Too many checks'),
    );
  });

  it('says when there is nothing to do, or no goals', async () => {
    current = { ...overview, lastRun: { ...overview.lastRun!, evaluations: [] } };
    show(<SuggestionsScreen />);
    expect((await screen.findByTestId('suggestions-clear')).textContent).toBe('Nothing needs you');
    cleanup();
    current = { ...overview, goals: [], lastRun: null };
    show(<SuggestionsScreen />);
    expect((await screen.findByTestId('suggestions-clear')).textContent).toBe('No goals yet');
    expect(screen.queryByTestId('suggestions-check')).toBeNull();
  });

  it('offers a retry when it cannot load or makes no sense', async () => {
    server.use(get('/api/proactivity/overview', { goals: 'none' }));
    show(<SuggestionsScreen />);
    fireEvent.click(await screen.findByText('Try again'));
    await waitFor(() => expect(requests.length).toBe(2));
    expect(screen.getByText('Suggestions unavailable')).toBeTruthy();
  });
});

describe('FindingsScreen', () => {
  it('lists what was handled, with its undo, and where every other goal stands', async () => {
    current = {
      ...overview,
      actions: [suggestionAction({ goalId: 'goal-runway', kind: 'goal.pause', taskId: null })],
    };
    show(<FindingsScreen />);
    expect((await screen.findByTestId('finding-row-goal-skills')).textContent).toContain(
      'On track',
    );
    expect(screen.getByTestId('finding-row-goal-budget').textContent).toContain('Needs you');
    expect(screen.queryByTestId('finding-row-goal-runway')).toBeNull();
    fireEvent.click(screen.getByText('Resume'));
    await sent('POST /api/proactivity/actions/action-1/undo');
    expect(await screen.findByTestId('finding-row-goal-runway')).toBeTruthy();
  });
});

describe('FindingScreen', () => {
  it('pauses a goal that is waiting and goes back', async () => {
    server.use(answer({ goalId: 'goal-runway', kind: 'goal.pause', taskId: null }));
    show(<FindingScreen goalId="goal-runway" />);
    expect(await screen.findByText('Next check')).toBeTruthy();
    fireEvent.click(screen.getByText('Pause goal'));
    expect(await sent('POST /api/proactivity/actions')).toMatchObject({
      goalId: 'goal-runway',
      kind: 'goal.pause',
    });
    await waitFor(() => expect(mocks.back).toHaveBeenCalledOnce());
  });

  it('asks nothing about a goal on track, and says when a goal is gone', async () => {
    show(<FindingScreen goalId="goal-skills" />);
    expect(await screen.findByText('Two lessons booked.')).toBeTruthy();
    expect(screen.queryByTestId('suggestion-accept')).toBeNull();
    cleanup();
    show(<FindingScreen goalId="missing" />);
    expect(await screen.findByText('Goal unavailable')).toBeTruthy();
  });
});
