import { db, sql } from '@hominem/db/core';

import type {
  HealthDailySummaryOutput,
  HealthRecentWorkoutsOutput,
  HealthSleepSummaryOutput,
} from '../schemas/health.schema';
import { summarizeDays, toSleepSession, toWorkoutSummary } from './health-metrics';

function endOfDay(value: string): string {
  return `${value}T23:59:59.999Z`;
}

// ── health_daily_summary ────────────────────────────────────────────

export async function listHealthDailySummary(
  ownerUserId: string,
  input: { from?: string; to?: string; limit: number },
): Promise<HealthDailySummaryOutput> {
  const { from, to, limit } = input;

  let query = db
    .selectFrom('app.healthActivities as ha')
    .select(['ha.startsAt', 'ha.metrics', 'ha.source'])
    .where('ha.ownerUserid', '=', ownerUserId)
    .where('ha.activityType', 'in', ['tracker_sample', 'daily_summary', 'hourly_summary']);

  if (from) {
    query = query.where(sql`ha.starts_at::date`, '>=', from);
  }
  if (to) {
    query = query.where(sql`ha.starts_at::date`, '<=', to);
  }

  const rows = await query
    .orderBy(sql`ha.starts_at::date desc`)
    .limit(limit)
    .execute();

  const days = summarizeDays(rows);

  return { from: from ?? null, to: to ?? null, days, count: days.length };
}

// ── health_recent_workouts ──────────────────────────────────────────

export async function listHealthRecentWorkouts(
  ownerUserId: string,
  input: { from?: string; to?: string; limit: number },
): Promise<HealthRecentWorkoutsOutput> {
  const { from, to, limit } = input;

  let query = db
    .selectFrom('app.healthActivities as ha')
    .select(['ha.id', 'ha.activityType', 'ha.startsAt', 'ha.endsAt', 'ha.metrics', 'ha.source'])
    .where('ha.ownerUserid', '=', ownerUserId)
    .where('ha.activityType', 'not in', [
      'tracker_sample',
      'daily_summary',
      'hourly_summary',
      'sleep',
    ]);

  if (from) {
    query = query.where('ha.startsAt', '>=', from);
  }
  if (to) {
    query = query.where('ha.startsAt', '<=', endOfDay(to));
  }

  const rows = await query.orderBy('ha.startsAt', 'desc').limit(limit).execute();

  const workouts = rows.map(toWorkoutSummary);

  return { workouts, count: workouts.length };
}

// ── health_sleep_summary ────────────────────────────────────────────

export async function listHealthSleepSummary(
  ownerUserId: string,
  input: { from?: string; to?: string; limit: number },
): Promise<HealthSleepSummaryOutput> {
  const { from, to, limit } = input;

  let query = db
    .selectFrom('app.healthActivities as ha')
    .select(['ha.id', 'ha.startsAt', 'ha.endsAt', 'ha.metrics', 'ha.source'])
    .where('ha.ownerUserid', '=', ownerUserId)
    .where('ha.activityType', '=', 'sleep');

  if (from) {
    query = query.where('ha.startsAt', '>=', from);
  }
  if (to) {
    query = query.where('ha.startsAt', '<=', endOfDay(to));
  }

  const rows = await query.orderBy('ha.startsAt', 'desc').limit(limit).execute();

  const sessions = rows.map(toSleepSession);

  return { sessions, count: sessions.length };
}
