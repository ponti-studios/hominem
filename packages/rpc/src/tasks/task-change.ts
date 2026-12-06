import type { TasksCommandOutput } from '../types/tasks.types';
import { formatDue, formatLength, formatSchedule } from './task-when';

type Change = TasksCommandOutput['changes'][number];
type Task = Change['task'];

export interface ChangeLine {
  what: string;
  from: string;
  to: string;
}

const FIELDS: [label: string, read: (task: Task) => string][] = [
  ['Title', (task) => task.title],
  ['Due', (task) => (task.dueAt ? formatDue(task.dueAt) : '')],
  [
    'Scheduled',
    (task) =>
      task.scheduledStartAt ? formatSchedule(task.scheduledStartAt, task.scheduledEndAt) : '',
  ],
  ['Length', (task) => (task.durationMinutes ? formatLength(task.durationMinutes) : '')],
  ['Priority', (task) => task.priority],
  ['Location', (task) => task.location ?? ''],
  ['Notes', (task) => task.description ?? ''],
];

/** What the person reads under the reply: one line per thing that is now different. */
export function describeChange(change: Change): ChangeLine[] {
  const { task, before, kind } = change;
  if (kind === 'completed') return [{ what: task.title, from: '', to: 'done' }];
  if (kind === 'reopened') return [{ what: task.title, from: '', to: 'open again' }];
  if (!before) {
    const when = task.scheduledStartAt
      ? formatSchedule(task.scheduledStartAt, task.scheduledEndAt)
      : task.dueAt
        ? `due ${formatDue(task.dueAt)}`
        : 'added';
    return [{ what: task.title, from: '', to: when }];
  }
  return FIELDS.flatMap(([label, read]) => {
    // A slot's own range already says how long it is.
    if (label === 'Length' && (before.scheduledStartAt || task.scheduledStartAt)) return [];
    const from = read(before);
    const to = read(task);
    return from === to ? [] : [{ what: `${task.title} · ${label}`, from, to: to || 'none' }];
  });
}

/** Examples built from the person's own tasks. Each one does a single thing. */
export function listSuggestions(openTitles: string[]) {
  const [first, second, third] = openTitles;
  return [
    'add buy stamps tomorrow',
    'what’s due this week?',
    first ? `push “${first}” to Monday` : null,
    second ? `mark “${second}” done` : null,
    third ? `delete “${third}”` : null,
  ].filter((text) => text !== null);
}

export function taskSuggestions(completed: boolean) {
  return [
    'move this to Thursday at 9am',
    'add a sub-task: ',
    completed ? 'reopen this' : 'mark this done',
    'make this high priority',
    'delete this',
  ];
}

const GENERIC_FAILURE = 'That didn’t go through.';

/**
 * What to tell someone when a request fails. The API client throws with the raw response body as
 * the message, so only a refusal (4xx) has a sentence worth showing.
 */
export function failureMessage(error: unknown): string {
  if (!(error instanceof Error) || !('status' in error)) return GENERIC_FAILURE;
  if (typeof error.status !== 'number' || error.status >= 500) return GENERIC_FAILURE;
  try {
    const body: { message?: unknown } = JSON.parse(error.message);
    return typeof body.message === 'string' && body.message ? body.message : GENERIC_FAILURE;
  } catch {
    return GENERIC_FAILURE;
  }
}
