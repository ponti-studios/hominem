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
    if (label === 'Length' && (before.scheduledStartAt || task.scheduledStartAt)) return [];
    const from = read(before);
    const to = read(task);
    return from === to ? [] : [{ what: `${task.title} · ${label}`, from, to: to || 'none' }];
  });
}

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

export function failureMessage(error: unknown): string {
  if (!(error instanceof Error) || !('status' in error) || !('reason' in error)) {
    return GENERIC_FAILURE;
  }
  if (typeof error.status !== 'number' || error.status >= 500) return GENERIC_FAILURE;
  return typeof error.reason === 'string' ? error.reason : GENERIC_FAILURE;
}
