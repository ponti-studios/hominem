const taskDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
});

export function formatTaskDate(value: string) {
  return taskDateFormatter.format(new Date(value));
}
