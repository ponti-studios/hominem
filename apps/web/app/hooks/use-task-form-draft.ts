import type { TasksCreateInput } from '@hominem/rpc/types';
import { useCallback, useState } from 'react';

export type Priority = 'low' | 'medium' | 'high';

/** Only submittable form data. UI state (accordion open, parse text) lives in components. */
export interface TaskFormDraft {
  title: string;
  description: string;
  priority: Priority;
  dueAt: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  durationMinutes: string;
  location: string;
}

export type TaskFormPatch = Partial<
  Pick<
    TaskFormDraft,
    'dueAt' | 'scheduledStartAt' | 'scheduledEndAt' | 'durationMinutes' | 'location'
  >
>;

export function toLocalInputValue(iso: string | null | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInputValue(value: string) {
  return value ? new Date(value).toISOString() : null;
}

const EMPTY_DRAFT: TaskFormDraft = {
  title: '',
  description: '',
  priority: 'medium',
  dueAt: '',
  scheduledStartAt: '',
  scheduledEndAt: '',
  durationMinutes: '',
  location: '',
};

/** Returns an error message or null. */
export function validateTaskDraft(draft: TaskFormDraft): string | null {
  if (!draft.title.trim()) return 'Title is required.';
  const nextStart = fromLocalInputValue(draft.scheduledStartAt);
  const nextEnd = fromLocalInputValue(draft.scheduledEndAt);
  if ((nextStart === null) !== (nextEnd === null)) {
    return 'Set both a start and an end time, or neither.';
  }
  if (nextStart && nextEnd && new Date(nextEnd) <= new Date(nextStart)) {
    return 'End time must be after the start time.';
  }
  if (draft.durationMinutes.trim()) {
    const duration = Number(draft.durationMinutes);
    if (!Number.isInteger(duration) || duration <= 0) {
      return 'Duration must be a whole number of minutes.';
    }
  }
  return null;
}

export function useTaskFormDraft() {
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  const setField = useCallback(
    <K extends keyof TaskFormDraft>(field: K, value: TaskFormDraft[K]) => {
      setDraft((current) => (current[field] === value ? current : { ...current, [field]: value }));
    },
    [],
  );

  const applyParsedWhen = useCallback((patch: TaskFormPatch) => {
    setDraft((current) => ({
      ...current,
      ...patch,
      ...(patch.dueAt !== undefined ||
      patch.scheduledStartAt !== undefined ||
      patch.scheduledEndAt !== undefined
        ? {
            dueAt: patch.dueAt ?? '',
            scheduledStartAt: patch.scheduledStartAt ?? '',
            scheduledEndAt: patch.scheduledEndAt ?? '',
          }
        : {}),
    }));
  }, []);

  const toCreateInput = useCallback(
    (): TasksCreateInput => ({
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      artifactType: 'task',
      priority: draft.priority,
      dueAt: fromLocalInputValue(draft.dueAt),
      scheduledStartAt: fromLocalInputValue(draft.scheduledStartAt),
      scheduledEndAt: fromLocalInputValue(draft.scheduledEndAt),
      durationMinutes: draft.durationMinutes.trim() ? Number(draft.durationMinutes) : null,
      location: draft.location.trim() || null,
    }),
    [draft],
  );

  return { draft, setField, applyParsedWhen, toCreateInput };
}
