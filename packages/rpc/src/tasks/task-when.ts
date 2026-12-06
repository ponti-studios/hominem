const dayFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const dayWithYearFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** A due date saved at local midnight means "that day", not a time. */
export function isDateOnly(date: Date) {
  return date.getHours() === 0 && date.getMinutes() === 0;
}

function formatDay(date: Date, now = new Date()) {
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.getFullYear() === now.getFullYear()
    ? dayFormatter.format(date)
    : dayWithYearFormatter.format(date);
}

export function formatLength(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatDue(value: string, now = new Date()) {
  const date = new Date(value);
  const day = formatDay(date, now);
  return isDateOnly(date) ? day : `${day}, ${timeFormatter.format(date)}`;
}

export function formatSchedule(start: string, end: string | null, now = new Date()) {
  const from = new Date(start);
  const label = `${formatDay(from, now)}, ${timeFormatter.format(from)}`;
  if (!end) return label;
  const to = new Date(end);
  return startOfDay(from) === startOfDay(to)
    ? `${label} – ${timeFormatter.format(to)}`
    : `${label} – ${formatDay(to, now)}, ${timeFormatter.format(to)}`;
}

export function isOverdue(value: string, now = new Date()) {
  const date = new Date(value);
  return isDateOnly(date) ? startOfDay(date) < startOfDay(now) : date.getTime() < now.getTime();
}
