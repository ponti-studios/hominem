import { isObject } from '@hominem/utils';
import { sql, type Selectable } from 'kysely';

import type { DbHandle } from '../../transaction';
import { runInTransaction } from '../../transaction';
import type { AppHealthActivities, AppHealthObservations } from '../../types/database';

// Apple Health samples pushed from the app (docs/tasks/health-domain.md).
// Weight is an observation, a workout is an activity; both carry the sample's
// HealthKit UUID as external_id so re-syncing updates instead of duplicating.

export const HEALTHKIT_SOURCE = 'apple_health';

type ObservationRow = Selectable<AppHealthObservations>;
type ActivityRow = Selectable<AppHealthActivities>;

export interface HealthWeightSample {
  externalId: string;
  kg: number;
  measuredAt: string;
}

export interface HealthWorkoutSample {
  externalId: string;
  activityType: string;
  startedAt: string;
  endedAt: string;
  durationS: number;
  calories: number | null;
  distanceM: number | null;
}

export interface HealthWeightRecord {
  id: string;
  kg: number;
  measuredAt: string;
}

export interface HealthWorkoutRecord {
  id: string;
  activityType: string;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  calories: number | null;
  distanceM: number | null;
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
}

function toIso(value: string | Date): string {
  return new Date(value).toISOString();
}

function toWeight(row: ObservationRow): HealthWeightRecord {
  return { id: row.id, kg: numberOrNull(row.value) ?? 0, measuredAt: toIso(row.observedAt) };
}

// The Kysely camel-case plugin renames nested JSON keys on read (duration_s -> durationS),
// so read either spelling.
function metric(metrics: Record<string, unknown>, snake: string, camel: string): number | null {
  return numberOrNull(metrics[snake] ?? metrics[camel]);
}

function toWorkout(row: ActivityRow): HealthWorkoutRecord {
  const metrics = isObject(row.metrics) ? row.metrics : {};
  return {
    id: row.id,
    activityType: row.activityType,
    startedAt: toIso(row.startsAt),
    endedAt: row.endsAt ? toIso(row.endsAt) : null,
    durationS: metric(metrics, 'duration_s', 'durationS'),
    calories: numberOrNull(metrics.calories),
    distanceM: metric(metrics, 'distance_m', 'distanceM'),
  };
}

/** Upserts a batch of samples in one transaction. Returns how many of each were written. */
export async function syncHealthKit(input: {
  userId: string;
  weights: HealthWeightSample[];
  workouts: HealthWorkoutSample[];
}): Promise<{ weights: number; workouts: number }> {
  const { userId, weights, workouts } = input;
  return runInTransaction(async (trx) => {
    if (weights.length > 0) {
      await trx
        .insertInto('app.healthObservations')
        .values(
          weights.map((sample) => ({
            ownerUserid: userId,
            observationType: 'weight',
            observedAt: sample.measuredAt,
            value: String(sample.kg),
            unit: 'kg',
            source: HEALTHKIT_SOURCE,
            externalId: sample.externalId,
          })),
        )
        .onConflict((oc) =>
          oc
            .columns(['ownerUserid', 'source', 'externalId'])
            .where('externalId', 'is not', null)
            .doUpdateSet((eb) => ({
              observedAt: eb.ref('excluded.observedAt'),
              value: eb.ref('excluded.value'),
            })),
        )
        .execute();
    }
    if (workouts.length > 0) {
      await trx
        .insertInto('app.healthActivities')
        .values(
          workouts.map((sample) => ({
            ownerUserid: userId,
            activityType: sample.activityType,
            startsAt: sample.startedAt,
            endsAt: sample.endedAt,
            source: HEALTHKIT_SOURCE,
            externalId: sample.externalId,
            metrics: JSON.stringify({
              duration_s: Math.round(sample.durationS),
              ...(sample.calories === null ? {} : { calories: sample.calories }),
              ...(sample.distanceM === null ? {} : { distance_m: sample.distanceM }),
            }),
          })),
        )
        .onConflict((oc) =>
          oc
            .columns(['ownerUserid', 'source', 'externalId'])
            .where('externalId', 'is not', null)
            .doUpdateSet((eb) => ({
              activityType: eb.ref('excluded.activityType'),
              startsAt: eb.ref('excluded.startsAt'),
              endsAt: eb.ref('excluded.endsAt'),
              metrics: eb.ref('excluded.metrics'),
            })),
        )
        .execute();
    }
    return { weights: weights.length, workouts: workouts.length };
  });
}

export async function listHealthWeights(
  db: DbHandle,
  input: { userId: string; limit: number },
): Promise<HealthWeightRecord[]> {
  const rows = await db
    .selectFrom('app.healthObservations')
    .selectAll()
    .where('ownerUserid', '=', input.userId)
    .where('observationType', '=', 'weight')
    .orderBy('observedAt', 'desc')
    .limit(input.limit)
    .execute();
  return rows.map(toWeight);
}

export async function listHealthWorkouts(
  db: DbHandle,
  input: { userId: string; limit: number },
): Promise<HealthWorkoutRecord[]> {
  const rows = await db
    .selectFrom('app.healthActivities')
    .selectAll()
    .where('ownerUserid', '=', input.userId)
    .where('source', '=', HEALTHKIT_SOURCE)
    .orderBy('startsAt', 'desc')
    .limit(input.limit)
    .execute();
  return rows.map(toWorkout);
}

/** When the newest synced sample started, so the app can sync only what is new. */
export async function getHealthKitCursor(
  db: DbHandle,
  input: { userId: string },
): Promise<{ weightAt: string | null; workoutAt: string | null }> {
  const [weight, workout] = await Promise.all([
    db
      .selectFrom('app.healthObservations')
      .select(sql<string | null>`max(observed_at)`.as('latest'))
      .where('ownerUserid', '=', input.userId)
      .where('source', '=', HEALTHKIT_SOURCE)
      .executeTakeFirst(),
    db
      .selectFrom('app.healthActivities')
      .select(sql<string | null>`max(starts_at)`.as('latest'))
      .where('ownerUserid', '=', input.userId)
      .where('source', '=', HEALTHKIT_SOURCE)
      .executeTakeFirst(),
  ]);
  return {
    weightAt: weight?.latest ? toIso(weight.latest) : null,
    workoutAt: workout?.latest ? toIso(workout.latest) : null,
  };
}
