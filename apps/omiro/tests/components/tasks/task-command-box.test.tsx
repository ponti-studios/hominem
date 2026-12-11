// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const command = vi.fn();
const steps = vi.fn();
const create = vi.fn();
const remove = vi.fn();

vi.mock('~/services/tasks/use-task-command', () => ({
  useTaskCommand: () => ({ mutateAsync: command, isPending: false }),
  useTaskSteps: () => ({ mutateAsync: steps, isPending: false }),
}));
vi.mock('~/services/tasks/use-task-create', () => ({
  useTaskCreate: () => ({ mutateAsync: create, isPending: false }),
}));
vi.mock('~/services/tasks/use-task-delete', () => ({
  useTaskDelete: () => ({ mutateAsync: remove, isPending: false }),
}));

interface PressProps {
  children?: React.ReactNode;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}
const Press = ({ children, accessibilityLabel, disabled, onPress, testID }: PressProps) => (
  <button
    aria-label={accessibilityLabel}
    data-testid={testID}
    disabled={disabled}
    onClick={onPress}
    type="button"
  >
    {children}
  </button>
);
const Box = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
  <div data-testid={testID}>{children}</div>
);

vi.mock('react-native', () => ({
  Pressable: Press,
  ScrollView: Box,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: Box,
}));
vi.mock('~/components/theme', async () => ({
  ...(await import('../../mocks/theme')).themeModuleMock,
  fontFamilies: { sans: 'sans' },
  hairline: 1,
  withAlpha: (color: string) => color,
}));
vi.mock('~/components/ui', async () => ({
  Surface: (await import('../../mocks/surface')).surfaceModuleMock.Surface,
  TextField: ({
    onChangeText,
    onFocus,
    testID,
    value,
  }: {
    onChangeText: (value: string) => void;
    onFocus?: () => void;
    testID: string;
    value: string;
  }) => (
    <input
      data-testid={testID}
      onChange={(event) => onChangeText(event.target.value)}
      onFocus={onFocus}
      value={value}
    />
  ),
}));
vi.mock('~/components/ui/fade-scroll-row', () => ({ FadeScrollRow: Box }));
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/pressable-scale', () => ({ PressableScale: Press }));

const { TaskCommandBox } = await import('~/components/tasks/TaskCommandBox');

const empty = { status: 'done', reply: 'Ok.', changes: [], deletes: [], choices: [], matches: [] };

function setup(onChanged?: (ids: string[]) => void) {
  render(
    <TaskCommandBox onChanged={onChanged} placeholder="Say it" suggestions={['delete “Gym”']} />,
  );
  const input = screen.getByTestId<HTMLInputElement>('task-composer-input');
  const send = (text: string) => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.click(screen.getByTestId('task-composer-submit'));
  };
  return { input, send };
}

describe('TaskCommandBox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    steps.mockResolvedValue({ undo: [] });
    create.mockResolvedValue({ id: 'new', title: 'buy stamps' });
    remove.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('fills the input from an example without sending it', () => {
    const { input } = setup();
    // Examples show once the person is in the box.
    expect(screen.queryByRole('button', { name: 'delete “Gym”' })).toBeNull();
    fireEvent.focus(screen.getByTestId('task-composer-input'));
    fireEvent.click(screen.getByRole('button', { name: 'delete “Gym”' }));
    expect(input.value).toBe('delete “Gym”');
    expect(command).not.toHaveBeenCalled();
  });

  it('deletes only after a yes', async () => {
    command.mockResolvedValue({ ...empty, deletes: [{ id: 'g', title: 'Gym', subtaskCount: 0 }] });
    const changed = vi.fn();
    const { send } = setup(changed);
    send('delete gym');

    const yes = await screen.findByRole('button', { name: 'Delete' });
    expect(steps).not.toHaveBeenCalled();
    fireEvent.click(yes);
    await waitFor(() => expect(steps).toHaveBeenCalledWith([{ type: 'delete', id: 'g' }]));
    await waitFor(() => expect(changed).toHaveBeenLastCalledWith(['g']));
  });

  it('sends the same sentence again with the task they picked', async () => {
    command.mockResolvedValue({
      ...empty,
      status: 'clarify',
      reply: 'Which call?',
      choices: [{ id: 'm', title: 'Call Mum' }],
    });
    const { send } = setup();
    send('mark the call done');

    fireEvent.click(await screen.findByRole('button', { name: 'Call Mum' }));
    await waitFor(() =>
      expect(command).toHaveBeenLastCalledWith({
        text: 'mark the call done',
        taskId: undefined,
        chosenTaskId: 'm',
      }),
    );
  });

  it('saves the text on the device when the assistant is unreachable, and can undo it', async () => {
    command.mockRejectedValue(new Error('Tasks could not reach the server'));
    const { input, send } = setup();
    send('buy stamps');

    fireEvent.click(await screen.findByRole('button', { name: 'Add as a plain task' }));
    await screen.findByText('Added as written.');
    expect(create).toHaveBeenCalledWith({ title: 'buy stamps', notes: null });
    expect(input.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('new'));
    expect(steps).not.toHaveBeenCalled();
  });
});
