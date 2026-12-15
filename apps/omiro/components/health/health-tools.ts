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

/** Parses an optional 1–10 pain level. Blank input clears the level. */
export function parsePainLevel(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    throw new Error('Enter a whole number from 1 to 10.');
  }
  const value = Number(trimmed);
  if (value < 1 || value > 10) {
    throw new Error('Enter a whole number from 1 to 10.');
  }
  return value;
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
