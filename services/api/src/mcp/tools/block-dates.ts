const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayAndYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
const format = (formatter: Intl.DateTimeFormat, date: string) =>
  formatter.format(new Date(`${date}T00:00:00Z`));

/** Two calendar days as a card shows them. A range into another year says so on both. */
export function daySpan(from: string, to: string): string {
  const formatter = from.slice(0, 4) === to.slice(0, 4) ? day : dayAndYear;
  return `${format(formatter, from)} – ${format(formatter, to)}`;
}
