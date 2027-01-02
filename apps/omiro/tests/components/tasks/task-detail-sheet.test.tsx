// @vitest-environment jsdom
import { formatDue, formatSchedule } from '@hominem/rpc/task-when';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryTaskStore } from '~/services/tasks/sync/memory-task-store';
import { createTaskService, type TaskService } from '~/services/tasks/sync/task-service';

import { dialogs } from '../../mocks/react-native';
import { createFakeTaskServer } from '../../services/tasks/sync/fake-task-server';

const mocks = vi.hoisted((): { service: TaskService | null } => ({ service: null }));

vi.mock('react-native', async () => (await import('../../mocks/react-native')).reactNativeMock);
vi.mock('@expo/ui/community/datetime-picker', () => ({
  default: ({
    onValueChange,
    testID,
  }: {
    onValueChange: (event: null, date: Date) => void;
    testID: string;
  }) => (
    <input
      data-testid={testID}
      onChange={(event) => onValueChange(null, new Date(event.target.value))}
    />
  ),
}));
vi.mock('~/components/theme', async () => ({
  ...(await import('../../mocks/theme')).themeModuleMock,
  hairline: 1,
}));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/react-native')).textFieldMock,
);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/EmptyState', () => ({
  EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
}));
vi.mock('~/components/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onToggle,
    testID,
  }: {
    checked: boolean;
    onToggle: () => void;
    testID: string;
  }) => <input checked={checked} data-testid={testID} onChange={onToggle} type="checkbox" />,
}));
vi.mock('~/components/ui/bottom-sheet', () => ({
  BottomSheet: ({ children, visible }: { children: React.ReactNode; visible: boolean }) =>
    visible ? <div data-testid="sheet">{children}</div> : null,
}));
vi.mock('~/components/tasks/TaskCommandBox', () => ({ TaskCommandBox: () => null }));
vi.mock('~/components/tasks/TaskLocationField', () => ({ TaskLocationField: () => null }));
vi.mock('~/services/tasks/notifications/reminder-access', () => ({ askForReminders: vi.fn() }));
vi.mock('~/services/tasks/task-service-instance', () => ({ getTaskService: () => mocks.service }));

const { AllTasksScreen } = await import('~/components/tasks/AllTasksScreen');

function setup() {
  const server = createFakeTaskServer();
  let id = 0;
  const service = createTaskService({
    getApi: () => server.api,
    newId: () => `task-${++id}`,
    store: createMemoryTaskStore(),
  });
  mocks.service = service;
  return { server, service };
}

let world: ReturnType<typeof setup>;

beforeEach(() => {
  world = setup();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderScreen() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AllTasksScreen />
    </QueryClientProvider>,
  );
}

async function openTask(id: string) {
  const view = renderScreen();
  fireEvent.click(await screen.findByTestId(`unscheduled-task-${id}`));
  await screen.findByTestId('task-title');
  return view;
}

const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
const onServer = (id: string, expected: object) =>
  waitFor(() => expect(world.server.rows.get(id)).toMatchObject(expected));

describe('TaskDetailSheet', () => {
  it('saves the title and notes when you leave them', async () => {
    const task = world.service.create({ title: 'Call dentist' });
    await openTask(task.id);

    type('task-title', '  Call the dentist ');
    fireEvent.blur(screen.getByTestId('task-title'));
    type('task-notes', 'Ask about Friday');
    fireEvent.blur(screen.getByTestId('task-notes'));

    await onServer(task.id, { description: 'Ask about Friday', title: 'Call the dentist' });
  });

  it('never saves an empty title', async () => {
    const task = world.service.create({ title: 'Call dentist' });
    await openTask(task.id);
    type('task-title', ' ');
    fireEvent.blur(screen.getByTestId('task-title'));
    expect(screen.getByTestId('task-title').getAttribute('value')).toBe('Call dentist');
    expect(world.service.get(task.id)?.title).toBe('Call dentist');
  });

  it('saves what was being typed when the sheet goes away', async () => {
    const task = world.service.create({ title: 'Call dentist' });
    const view = await openTask(task.id);
    type('task-notes', 'Half a thought');
    view.unmount();
    await onServer(task.id, { description: 'Half a thought' });
  });

  it('keeps the text and says so when a save fails', async () => {
    const task = world.service.create({ title: 'Call dentist' });
    await openTask(task.id);
    vi.spyOn(world.service, 'update').mockImplementation(() => {
      throw new Error('gone');
    });
    type('task-title', 'Call the vet');
    fireEvent.blur(screen.getByTestId('task-title'));
    expect(await screen.findByText('Couldn’t save. Try again')).toBeTruthy();
    expect(screen.getByTestId('task-title').getAttribute('value')).toBe('Call the vet');
  });

  it('sets, times and clears a due date', async () => {
    const task = world.service.create({ title: 'Pay rent' });
    await openTask(task.id);
    press('task-due');
    press('task-due-today');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    await onServer(task.id, { dueAt: today.toISOString(), scheduledStartAt: null });

    fireEvent.click(await screen.findByTestId('task-due-time-add'));
    today.setHours(9);
    await onServer(task.id, { dueAt: today.toISOString() });
    expect(screen.getByTestId('task-due').getAttribute('aria-label')).toContain(
      formatDue(today.toISOString()),
    );

    press('task-due-clear');
    await onServer(task.id, { dueAt: null });
  });

  it('schedules a slot, changes its length, and leaves the deadline alone', async () => {
    const dueAt = new Date(2030, 0, 10).toISOString();
    const task = world.service.create({ title: 'Write report', dueAt });
    await openTask(task.id);
    press('task-schedule');
    press('task-schedule-tomorrow');
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(9, 0, 0, 0);
    const end = (minutes: number) => new Date(start.getTime() + minutes * 60_000).toISOString();
    const slot = { dueAt, scheduledStartAt: start.toISOString() };
    await onServer(task.id, { ...slot, durationMinutes: 60, scheduledEndAt: end(60) });

    press('task-length-30');
    await onServer(task.id, { ...slot, durationMinutes: 30, scheduledEndAt: end(30) });
    expect(screen.getByTestId('task-schedule').getAttribute('aria-label')).toContain(
      formatSchedule(start.toISOString(), end(30)),
    );

    press('task-schedule-clear');
    await onServer(task.id, { dueAt, durationMinutes: null, scheduledStartAt: null });
  });

  it('picks a priority from the system sheet', async () => {
    const task = world.service.create({ title: 'Pay rent' });
    await openTask(task.id);
    press('task-priority');
    act(() => dialogs.actionSheet.mock.calls[0]?.[1](0));
    await onServer(task.id, { priority: 'high' });
  });

  it('adds, finishes, opens and deletes subtasks', async () => {
    const task = world.service.create({ title: 'Move house' });
    await openTask(task.id);
    type('subtask-input', 'Book a van');
    fireEvent.keyDown(screen.getByTestId('subtask-input'), { key: 'Enter' });
    const added = await screen.findByText('Book a van');
    expect(added).toBeTruthy();
    expect(screen.getByTestId('subtask-input').getAttribute('value')).toBe('');
    await onServer('task-2', { parentTaskId: task.id, title: 'Book a van' });

    press('subtask-check-task-2');
    await onServer('task-2', { status: 'completed' });

    press('subtask-task-2');
    expect(screen.getByTestId('task-title').getAttribute('value')).toBe('Book a van');
    expect(screen.queryByTestId('subtask-input')).toBeNull();
    press('task-delete');
    expect(world.service.get('task-2')).not.toBeNull();
    act(() => dialogs.alert.mock.calls[0]?.[2][1].onPress());
    await waitFor(() => expect(world.service.get('task-2')).toBeNull());
    expect(screen.getByTestId('task-title').getAttribute('value')).toBe('Move house');
  });

  it('closes after deleting the task itself', async () => {
    const task = world.service.create({ title: 'Move house' });
    await openTask(task.id);
    press('task-delete');
    act(() => dialogs.alert.mock.calls[0]?.[2][1].onPress());
    await waitFor(() => expect(screen.queryByTestId('sheet')).toBeNull());
    expect(world.service.list()).toEqual([]);
  });
});

describe('AllTasksScreen', () => {
  it('shows open tasks by day and done tasks apart', async () => {
    world.service.create({ title: 'Far away', dueAt: new Date(2040, 0, 1).toISOString() });
    const done = world.service.create({ title: 'Finished' });
    world.service.complete(done.id, true);
    renderScreen();

    expect(await screen.findByText('Far away')).toBeTruthy();
    expect(screen.getByText('Upcoming')).toBeTruthy();
    expect(screen.queryByText('Finished')).toBeNull();

    press('all-tasks-done');
    expect(screen.getByText('Finished')).toBeTruthy();
    press(`task-check-${done.id}`);
    expect(await screen.findByText('Nothing done yet')).toBeTruthy();
  });

  it('says when there is nothing', async () => {
    renderScreen();
    expect(await screen.findByText('Nothing open')).toBeTruthy();
  });
});
