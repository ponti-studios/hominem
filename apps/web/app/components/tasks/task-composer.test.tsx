// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TaskComposer } from './task-composer';

const command = vi.fn();
const steps = vi.fn();
const create = vi.fn();

vi.mock('~/hooks/use-task-command', () => ({
  useTaskCommand: () => ({ mutateAsync: command, isPending: false }),
  useTaskSteps: () => ({ mutateAsync: steps, isPending: false }),
}));
vi.mock('~/hooks/use-tasks', () => ({
  useCreateTask: () => ({ mutateAsync: create, isPending: false }),
}));

const empty = { status: 'done', reply: 'Ok.', changes: [], deletes: [], choices: [], matches: [] };

function setup(onChanged?: (taskIds: string[]) => void) {
  render(
    <MemoryRouter>
      <TaskComposer onChanged={onChanged} placeholder="Say it" suggestions={['delete “Gym”']} />
    </MemoryRouter>,
  );
  const input = screen.getByRole<HTMLInputElement>('textbox');
  const send = (text: string) => {
    fireEvent.change(input, { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  };
  return { input, send };
}

describe('TaskComposer', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    // jsdom has no Web Animations; the scroll area asks for them.
    Element.prototype.getAnimations = () => [];
    command.mockReset();
    steps.mockReset().mockResolvedValue({ undo: [] });
    create.mockReset().mockResolvedValue({ id: 'new', title: 'buy stamps' });
  });
  afterEach(cleanup);

  it('shows suggestions only while the empty box is in use', () => {
    const { input } = setup();
    const suggestion = () => screen.queryByRole('button', { name: 'delete “Gym”' });
    expect(suggestion()).toBeNull();

    fireEvent.focus(input);
    expect(suggestion()).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Suggestions' }).className).toContain(
      '[&_[data-orientation]]:hidden',
    );
    fireEvent.change(input, { target: { value: 'b' } });
    expect(suggestion()).toBeNull();

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(suggestion()).toBeNull();
  });

  it('fills the box from a suggestion without sending it', () => {
    const { input } = setup();
    fireEvent.focus(input);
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
    // The list drops anything it was still showing for the deleted task.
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

  it('keeps what was typed and offers to save it as a task when the model fails', async () => {
    command.mockRejectedValue(
      Object.assign(new Error('AI limit reached'), { status: 429, reason: 'AI limit reached' }),
    );
    const { input, send } = setup();
    send('buy stamps');

    fireEvent.click(await screen.findByRole('button', { name: 'Add as a plain task' }));
    await screen.findByText('Added as written.');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: 'buy stamps' }));
    expect(input.value).toBe('');
  });
});
