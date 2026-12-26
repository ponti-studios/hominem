// Turning stored activity rows into the health summaries. No database: rows in, summaries out.
import { isObject } from '@hominem/utils';

import type {
  HealthDailySummaryOutput,
  HealthRecentWorkoutsOutput,
  HealthSleepSummaryOutput,
} from '../schemas/health.schema';

interface ActivityRow {
  startsAt: string;
  metrics: unknown;
  source: string | null;
}

interface SessionRow extends ActivityRow {
  id: string;
  endsAt: string | null;
}

interface WorkoutRow extends SessionRow {
  activityType: string;
}

// The camel-case Kysely plugin renames nested JSON keys on read (duration_s -> durationS), but
// the readers below use the stored snake_case names, so restore them.
function toSnakeKey(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function metricsRecord(metrics: unknown): Record<string, unknown> {
  if (!isObject(metrics)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(metrics).map(([key, value]) => [toSnakeKey(key), value]),
  );
}

/** One entry per day, newest first, adding up that day's samples. */
export function summarizeDays(rows: ActivityRow[]): HealthDailySummaryOutput['days'] {
  const grouped = new Map<
    string,
    { steps: number; distanceM: number; caloriesTotal: number; elevationM: number; source: string }
  >();
  for (const r of rows) {
    const date = r.startsAt.slice(0, 10);
    const m = metricsRecord(r.metrics);
    const existing = grouped.get(date) ?? {
      steps: 0,
      distanceM: 0,
      caloriesTotal: 0,
      elevationM: 0,
      source: r.source ?? '',
    };
    existing.steps += numberOr(m.steps, 0);
    existing.distanceM += numberOr(m.distance_m, 0);
    existing.caloriesTotal +=
      numberOr(m.calories, 0) + numberOr(m.calories_active, 0) + numberOr(m.calories_passive, 0);
    existing.elevationM += numberOr(m.elevation_m, 0);
    grouped.set(date, existing);
  }

  return [...grouped.entries()]
    .map(([date, v]) => ({
      date,
      steps: v.steps || null,
      distanceM: v.distanceM || null,
      caloriesTotal: v.caloriesTotal || null,
      elevationM: v.elevationM || null,
      source: v.source,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function toWorkoutSummary(r: WorkoutRow): HealthRecentWorkoutsOutput['workouts'][number] {
  const m = metricsRecord(r.metrics);
  return {
    id: r.id,
    activityType: r.activityType,
    startedAt: toIso(r.startsAt)!,
    endedAt: toIso(r.endsAt),
    durationS: intOrNull(m.duration_s),
    calories: numOrNull(m.calories),
    distanceM: numOrNull(m.distance_m),
    avgHeartRate: numOrNull(m.avg_heart_rate),
    minHeartRate: numOrNull(m.min_heart_rate),
    maxHeartRate: numOrNull(m.max_heart_rate),
    steps: intOrNull(m.steps),
    source: r.source ?? '',
  };
}

export function toSleepSession(r: SessionRow): HealthSleepSummaryOutput['sessions'][number] {
  const m = metricsRecord(r.metrics);
  const deep = intOrNull(m.deep_sleep_s) ?? 0;
  const light = intOrNull(m.light_sleep_s) ?? 0;
  const rem = intOrNull(m.rem_sleep_s) ?? 0;
  const allNull = m.deep_sleep_s == null && m.light_sleep_s == null && m.rem_sleep_s == null;

  return {
    id: r.id,
    startedAt: toIso(r.startsAt)!,
    endedAt: toIso(r.endsAt)!,
    totalSleepS: allNull ? null : deep + light + rem,
    deepSleepS: intOrNull(m.deep_sleep_s),
    lightSleepS: intOrNull(m.light_sleep_s),
    remSleepS: intOrNull(m.rem_sleep_s),
    awakeS: intOrNull(m.awake_s),
    avgHeartRate: numOrNull(m.avg_heart_rate),
    minHeartRate: numOrNull(m.min_heart_rate),
    maxHeartRate: numOrNull(m.max_heart_rate),
    wakeUpCount: intOrNull(m.wake_up_count),
    source: r.source ?? '',
  };
}

function toIso(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function numberOr(value: unknown, fallback: number): number {
  if (value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

function intOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = parseInt(String(value), 10);
  return Number.isNaN(n) ? null : n;
}
