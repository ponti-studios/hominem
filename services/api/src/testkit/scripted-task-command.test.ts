import { describe, expect, it } from 'vitest';

import {
  buildTaskCommandMessages,
  TaskCommandOutputSchema,
} from '../application/task-command.prompt';
import type { CommandTask, TaskCommandContext } from '../application/task-command.prompt';
import { scriptedTaskCommand } from './scripted-task-command';

function task(ref: string, title: string, extra: Partial<CommandTask> = {}): CommandTask {
  return {
    ref,
    title,
    status: 'pending',
    priority: 'medium',
    due: null,
    scheduled: null,
    durationMinutes: null,
    location: null,
    parentRef: null,
    ...extra,
  };
}

// Goes through the real message builder, so a change to the prompt's wording fails here
// instead of in a simulator run.
function ask(text: string, extra: Partial<TaskCommandContext> = {}) {
  const [, user] = buildTaskCommandMessages({
    text,
    referenceDate: '2026-12-06T18:00:00.000Z',
    timezone: 'America/Los_Angeles',
    tasks: [task('t1', 'Call the vet', { due: '2026-12-07' }), task('t2', 'Call the bank')],
    ...extra,
  });
  return TaskCommandOutputSchema.parse(scriptedTaskCommand(user!.content));
}

describe('scriptedTaskCommand', () => {
  it('adds one task per "add", due tomorrow when it says so', () => {
    expect(ask('add water the ferns tomorrow and add buy soil').operations).toMatchObject([
      { action: 'create', title: 'Water the ferns', due_date: '2026-12-07' },
      { action: 'create', title: 'Buy soil', due_date: null },
    ]);
  });

  it('finds what is due', () => {
    expect(ask('what is due this week?')).toMatchObject({ kind: 'find', matches: ['t1'] });
  });

  it('asks which task, then acts on the chosen one', () => {
    expect(ask('mark the call done')).toMatchObject({ kind: 'clarify', matches: ['t1', 't2'] });
    expect(ask('mark the call done', { chosenRef: 't2' }).operations).toMatchObject([
      { action: 'complete', ref: 't2' },
    ]);
  });

  it('deletes by name, or the task being looked at', () => {
    expect(ask('delete call the vet').operations).toMatchObject([{ action: 'delete', ref: 't1' }]);
    expect(ask('delete this', { currentRef: 't2' }).operations).toMatchObject([
      { action: 'delete', ref: 't2' },
    ]);
  });

  it('turns anything else down', () => {
    expect(ask('write me a poem').kind).toBe('unsupported');
  });
});
