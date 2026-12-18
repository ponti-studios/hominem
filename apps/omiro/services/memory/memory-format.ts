const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 1284 as "1,284". */
export function groupDigits(count: number): string {
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "1 fact", "4 facts", "1,284 facts". */
export function factsLabel(count: number): string {
  return count === 1 ? '1 fact' : `${groupDigits(count)} facts`;
}

/** When a fact was saved: "Saved today", "Saved Mon", "Saved 12 Sep". */
export function savedLabel(createdAt: string, now: Date = new Date()): string {
  const saved = new Date(createdAt);
  if (Number.isNaN(saved.getTime())) {
    return '';
  }
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((startOfDay(now).getTime() - startOfDay(saved).getTime()) / DAY_MS);
  if (days <= 0) {
    return 'Saved today';
  }
  if (days === 1) {
    return 'Saved yesterday';
  }
  if (days < 7) {
    return `Saved ${WEEKDAYS[saved.getDay()]}`;
  }
  return `Saved ${saved.getDate()} ${MONTHS[saved.getMonth()]}`;
}
