// Pure helpers for the health screens. No React, no storage — deterministic
// enough to unit-test under node. Ported from the standalone Health app.

const MAX_DOSES = 1_000_000;

export type MedicationSupply =
  | { valid: true; fullDoses: number; remaining: number }
  | { valid: false; fullDoses: 0; remaining: 0 };

/** Full doses in `supply` at `dosePerUnit` each, plus what's left over. Same units in, same units out. */
export function medicationSupply(supply: string, dosePerUnit: string): MedicationSupply {
  const supplyValue = Number(supply);
  const doseValue = Number(dosePerUnit);
  const valid =
    Number.isFinite(supplyValue) &&
    Number.isFinite(doseValue) &&
    supplyValue > 0 &&
    doseValue > 0 &&
    supplyValue <= MAX_DOSES &&
    doseValue <= MAX_DOSES &&
    Number.isFinite(supplyValue / doseValue) &&
    supplyValue / doseValue <= MAX_DOSES;
  if (!valid) {
    return { valid: false, fullDoses: 0, remaining: 0 };
  }
  const fullDoses = Math.floor(supplyValue / doseValue + 1e-10);
  const remaining = Math.max(0, supplyValue - fullDoses * doseValue);
  return { valid: true, fullDoses, remaining };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

/** Visits saved by earlier versions used free-form dates; those were records, not bookings. */
export function isLegacyVisit(date: string) {
  return !DATE_PATTERN.test(date);
}

export function formatVisitDate(date: string, time: string) {
  if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(time)) {
    return `${date} at ${time}`;
  }
  const value = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(value.getTime())) {
    return `${date} at ${time}`;
  }
  return `${value.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

export type VisitLike = { status: string; date: string; time: string };

export function isUpcomingVisit(visit: VisitLike, now: number = Date.now()) {
  if (visit.status !== 'upcoming') {
    return false;
  }
  if (!DATE_PATTERN.test(visit.date)) {
    return true;
  }
  const value = new Date(`${visit.date}T${visit.time}:00`).getTime();
  return Number.isFinite(value) && value >= now;
}

/** The wall-clock date and time an appointment form should store, in local time. */
export function toVisitDateTime(value: Date): { date: string; time: string } {
  const pad = (part: number) => String(part).padStart(2, '0');
  return {
    date: `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`,
    time: `${pad(value.getHours())}:${pad(value.getMinutes())}`,
  };
}

/** Parses a quantity someone typed, accepting a comma as the decimal mark. */
export function parseKitchenAmount(input: string): number {
  const value = input.trim().replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    throw new Error('Enter a quantity, such as 2 or 2.5.');
  }
  return Number(value);
}

/** Default visit date/time for a new booking: the next whole hour from now. */
export function defaultVisitTime(now: Date = new Date()): Date {
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(0);
  next.setHours(next.getHours() + 1);
  return next;
}

/** TestID-safe slug for items and labels entered by the user. */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Pain 1-3 reads as good, 4-6 as a warning, 7-10 as bad. No level yet has no tone. */
export function painTone(level: number | null): 'good' | 'warn' | 'bad' | null {
  if (level === null || !Number.isFinite(level) || level < 1) {
    return null;
  }
  if (level <= 3) {
    return 'good';
  }
  return level <= 6 ? 'warn' : 'bad';
}

const DAY_MS = 86_400_000;

/** How long ago something started, in the fewest words: Today, 3 days, 2 weeks. */
export function sinceLabel(iso: string, now: number = Date.now()) {
  const started = new Date(iso).getTime();
  if (!Number.isFinite(started)) {
    return '';
  }
  const days = Math.max(0, Math.floor((now - started) / DAY_MS));
  if (days === 0) {
    return 'Today';
  }
  if (days < 14) {
    return days === 1 ? '1 day' : `${days} days`;
  }
  const weeks = Math.floor(days / 7);
  return weeks < 9 ? `${weeks} weeks` : `${Math.floor(days / 30)} months`;
}

/** A visit as a headline: "Tue 17 Dec, 9:30". Legacy free-form dates come back as they were saved. */
export function visitHeadline(date: string, time: string) {
  if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(time)) {
    return date;
  }
  const value = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(value.getTime())) {
    return date;
  }
  const day = value.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const clock = value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${clock}`;
}

/** The two halves of a visit's date block in a row: weekday over day number. */
export function visitDateBlock(date: string): { weekday: string; day: string } | null {
  if (!DATE_PATTERN.test(date)) {
    return null;
  }
  const value = new Date(`${date}T00:00:00`);
  if (!Number.isFinite(value.getTime())) {
    return null;
  }
  return {
    weekday: value.toLocaleDateString(undefined, { weekday: 'short' }),
    day: String(value.getDate()),
  };
}

/** One-tap visit times for a new booking: tomorrow morning, next week, a fortnight out. */
export function visitQuickTimes(now: Date = new Date()) {
  const at = (days: number, hour: number) => {
    const value = new Date(now);
    value.setDate(value.getDate() + days);
    value.setHours(hour, 0, 0, 0);
    return value;
  };
  return [
    { key: 'tomorrow', label: 'Tomorrow 9:00', value: at(1, 9) },
    { key: 'week', label: 'Next week', value: at(7, 9) },
    { key: 'fortnight', label: 'In 2 weeks', value: at(14, 9) },
  ];
}
