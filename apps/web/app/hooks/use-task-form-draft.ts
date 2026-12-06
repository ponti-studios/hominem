export type Priority = 'low' | 'medium' | 'high';

/** The "when" fields a parsed phrase can fill, as local input values. */
export interface TaskFormPatch {
  dueAt?: string;
  scheduledStartAt?: string;
  scheduledEndAt?: string;
  durationMinutes?: string;
  location?: string;
}

export function toLocalInputValue(iso: string | null | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
