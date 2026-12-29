const dateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatPlaceDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return dateFormatter.format(date);
}

export function formatRating(value: number | null | undefined): string | undefined {
  return value == null ? undefined : value.toFixed(1);
}

export function splitTags(value: string): string[] {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function todayInputValue(): string {
  return new Date().toISOString().slice(0, 10);
}
