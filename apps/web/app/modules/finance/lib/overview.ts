/** Splits an already date-sorted list into runs that share a day. */
export function groupByDay<T extends { postedOn: string }>(rows: T[]) {
  const groups: { date: string; rows: T[] }[] = [];
  for (const row of rows) {
    const date = row.postedOn.slice(0, 10);
    const last = groups.at(-1);
    if (last?.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  return groups;
}

// Pinned to en-US and UTC so the server and the browser print the same day.
const dayHeading = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatDayHeading(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? date : dayHeading.format(day);
}
