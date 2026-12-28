import { db, sql } from '@hominem/db/core';
import {
  getHealthKitCursor as fetchHealthKitCursor,
  HealthRepository,
  listHealthWeights as fetchHealthWeights,
  listHealthWorkouts as fetchHealthWorkouts,
  syncHealthKit as persistHealthKitSync,
  type AppointmentStatus,
  type HealthWeightSample,
  type HealthWorkoutSample,
  type NewKitchenItem,
  type NewKitchenMeal,
} from '@hominem/db/health';

import type {
  HealthDailySummaryOutput,
  HealthRecentWorkoutsOutput,
  HealthSleepSummaryOutput,
} from '../schemas/health.schema';
import { summarizeDays, toSleepSession, toWorkoutSummary } from './health-metrics';

function endOfDay(value: string): string {
  return `${value}T23:59:59.999Z`;
}

/** Probes the database with a trivial read; throws when Postgres is unreachable. */
export async function checkDatabaseConnection(): Promise<void> {
  await db.selectFrom('user').select('id').limit(1).executeTakeFirst();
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

// ── symptoms and appointments ───────────────────────────────────────

export async function listHealthSymptoms(userId: string) {
  return HealthRepository.listSymptoms(db, { userId });
}

export async function createHealthSymptom(
  userId: string,
  input: { name: string; description?: string | null | undefined },
) {
  return HealthRepository.createSymptom(db, {
    userId,
    name: input.name,
    description: input.description ?? null,
  });
}

export async function updateHealthSymptom(
  userId: string,
  id: string,
  input: { painLevel?: number | null | undefined; notes?: string | null | undefined },
) {
  return HealthRepository.updateSymptom(db, {
    userId,
    id,
    painLevel: input.painLevel,
    notes: input.notes,
  });
}

export async function resolveHealthSymptom(userId: string, id: string) {
  return HealthRepository.resolveSymptom(db, { userId, id });
}

export async function deleteHealthSymptom(userId: string, id: string): Promise<void> {
  await HealthRepository.removeSymptom(db, { userId, id });
}

export async function listHealthAppointments(userId: string) {
  return HealthRepository.listAppointments(db, { userId });
}

export async function createHealthAppointment(
  userId: string,
  input: {
    doctorName: string;
    specialty?: string | undefined;
    location?: string | undefined;
    date: string;
    time: string;
    notes?: string | null | undefined;
  },
) {
  return HealthRepository.createAppointment(db, {
    userId,
    doctorName: input.doctorName,
    specialty: input.specialty ?? '',
    location: input.location ?? '',
    date: input.date,
    time: input.time,
    notes: input.notes ?? null,
  });
}

export async function setHealthAppointmentStatus(
  userId: string,
  id: string,
  status: AppointmentStatus,
) {
  return HealthRepository.setAppointmentStatus(db, { userId, id, status });
}

export async function deleteHealthAppointment(userId: string, id: string): Promise<void> {
  await HealthRepository.removeAppointment(db, { userId, id });
}

// ── kitchen ─────────────────────────────────────────────────────────

export async function getKitchenSnapshot(userId: string) {
  return HealthRepository.getKitchenSnapshot(db, { userId });
}

export async function addKitchenItem(userId: string, key: string, item: NewKitchenItem) {
  return HealthRepository.addKitchenItem({ userId, key, item });
}

export async function recountKitchenItem(
  userId: string,
  itemId: string,
  key: string,
  quantity: number,
) {
  return HealthRepository.recountKitchenItem({ userId, itemId, key, quantity });
}

export async function restockKitchenItem(
  userId: string,
  itemId: string,
  key: string,
  amount: number,
) {
  return HealthRepository.restockKitchenItem({ userId, itemId, key, amount });
}

export async function logKitchenMeal(userId: string, mealId: string, meal: NewKitchenMeal) {
  return HealthRepository.logKitchenMeal({ userId, mealId, meal });
}

export async function undoKitchenMeal(userId: string, mealId: string) {
  return HealthRepository.undoKitchenMeal({ userId, mealId });
}

// ── Apple Health sync ───────────────────────────────────────────────

export async function getHealthKitCursor(userId: string) {
  return fetchHealthKitCursor(db, { userId });
}

export async function syncHealthKit(
  userId: string,
  input: { weights: HealthWeightSample[]; workouts: HealthWorkoutSample[] },
) {
  return persistHealthKitSync({ userId, weights: input.weights, workouts: input.workouts });
}

export async function listHealthKitWeights(userId: string, limit: number) {
  return fetchHealthWeights(db, { userId, limit });
}

export async function listHealthKitWorkouts(userId: string, limit: number) {
  return fetchHealthWorkouts(db, { userId, limit });
}
