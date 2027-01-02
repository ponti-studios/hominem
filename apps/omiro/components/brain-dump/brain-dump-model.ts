import type { BrainDumpCommitInput, BrainDumpProposal } from '@hominem/rpc/types';

import { dayLabel, isDateOnly } from '~/components/tasks/task-time';
import { formatClockTime } from '~/services/date/format-date';

export interface TaskDraft {
  id: string;
  kind: 'task';
  selected: boolean;
  title: string;
  description: string;
  dueAt: string | null;
  /** Kept as proposed: Omiro's tasks do not show a priority. */
  priority?: 'low' | 'medium' | 'high';
}

export interface NoteDraft {
  id: string;
  kind: 'note';
  selected: boolean;
  title: string;
  content: string;
}

export type Draft = TaskDraft | NoteDraft;

export function toDrafts({ notes, tasks }: Pick<BrainDumpProposal, 'notes' | 'tasks'>): Draft[] {
  return [
    ...tasks.map((task, index): TaskDraft => ({
      id: `task-${index}`,
      kind: 'task',
      selected: true,
      title: task.title,
      description: task.description ?? '',
      dueAt: task.dueAt ?? null,
      ...(task.priority ? { priority: task.priority } : {}),
    })),
    ...notes.map((note, index): NoteDraft => ({
      id: `note-${index}`,
      kind: 'note',
      selected: true,
      title: note.title ?? '',
      content: note.content,
    })),
  ];
}

const isComplete = (draft: Draft) =>
  (draft.kind === 'task' ? draft.title : draft.content).trim().length > 0;

export const MISSING_TEXT = 'An item you kept has no text.';

/** The chosen drafts as the API takes them, or null when one has lost the text it needs. */
export function toCommitInput(drafts: readonly Draft[]): BrainDumpCommitInput | null {
  const chosen = drafts.filter((draft) => draft.selected);
  if (chosen.length === 0 || !chosen.every(isComplete)) {
    return null;
  }
  const tasks = chosen.flatMap((draft) => {
    if (draft.kind !== 'task') {
      return [];
    }
    const description = draft.description.trim();
    return [
      {
        title: draft.title.trim(),
        ...(description ? { description } : {}),
        ...(draft.priority ? { priority: draft.priority } : {}),
        ...(draft.dueAt ? { dueAt: draft.dueAt } : {}),
      },
    ];
  });
  const notes = chosen.flatMap((draft) => {
    if (draft.kind !== 'note') {
      return [];
    }
    const title = draft.title.trim();
    return [{ ...(title ? { title } : {}), content: draft.content.trim() }];
  });
  return {
    ...(tasks.length > 0 ? { tasks } : {}),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export function countLabel(tasks: number, notes: number) {
  return [tasks > 0 ? plural(tasks, 'task') : null, notes > 0 ? plural(notes, 'note') : null]
    .filter(Boolean)
    .join(', ');
}

/** The same time of day on another day. A task that had no date gets the day alone. */
export function moveToDay(dueAt: string | null, day: Date | null) {
  if (!day) {
    return null;
  }
  const time = dueAt ? new Date(dueAt) : null;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    time?.getHours() ?? 0,
    time?.getMinutes() ?? 0,
  ).toISOString();
}

export function dueLabel(dueAt: string) {
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return isDateOnly(dueAt) ? dayLabel(date) : `${dayLabel(date)}, ${formatClockTime(date)}`;
}
