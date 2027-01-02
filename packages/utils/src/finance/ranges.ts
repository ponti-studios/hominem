export const RANGE_OPTIONS = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '12m', label: '12M' },
  { value: 'ytd', label: 'This year' },
  { value: 'custom', label: 'Custom' },
] as const;

export type RangePreset = Exclude<(typeof RANGE_OPTIONS)[number]['value'], 'custom'>;

const MONTHS_BACK = { '1m': 0, '3m': 2, '6m': 5, '12m': 11 };

/** Ranges start on the first of a month, so every bar but the current one is a whole month. */
export function presetRange(preset: RangePreset, today: Date) {
  const month = preset === 'ytd' ? 0 : today.getMonth() - MONTHS_BACK[preset];
  return { from: new Date(today.getFullYear(), month, 1), to: today };
}

/** YYYY-MM-DD in the reader's own calendar: toISOString would slip a day east of Greenwich. */
export function isoDay(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`;
}

export function timesLabel(count: number) {
  return count === 1 ? '1 transaction' : `${count} transactions`;
}

export type GroupBy = 'month' | 'week' | 'day';

/** One month is a single monthly bucket, so it reads by day. */
export function defaultGroupBy(preset: RangePreset): GroupBy {
  return preset === '1m' ? 'day' : 'month';
}

// Pinned to en-US and UTC so the server and the browser print the same period.
const monthLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** Names a series bucket: 'YYYY-MM' for months, 'YYYY-MM-DD' for weeks and days. */
export function bucketLabel(date: string, groupBy: GroupBy) {
  const parsed = new Date(`${groupBy === 'month' ? `${date}-01` : date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  if (groupBy === 'month') return monthLabel.format(parsed);
  return groupBy === 'week' ? `Week of ${dayLabel.format(parsed)}` : dayLabel.format(parsed);
}
