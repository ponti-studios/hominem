import type {
  HealthKitCursor,
  HealthKitSyncBatch,
  HealthWeightSample,
  HealthWorkoutSample,
} from '@hominem/rpc/types';

import type {
  HealthKitStatus,
  NativeWeightSample,
  NativeWorkoutSample,
} from '~/modules/omiro-health';

const BATCH_SIZE = 500;
const OVERLAP_MS = 7 * 86_400_000;

const MIN_KG = 1;
const MAX_KG = 700;

export interface HealthKitSource {
  getAuthorizationStatus(): Promise<HealthKitStatus>;
  requestAccess(): Promise<HealthKitStatus>;
  queryWeights(sinceMs: number | null, limit: number): Promise<NativeWeightSample[]>;
  queryWorkouts(sinceMs: number | null, limit: number): Promise<NativeWorkoutSample[]>;
}

export interface HealthKitRemote {
  getCursor(): Promise<HealthKitCursor>;
  push(batch: HealthKitSyncBatch): Promise<void>;
}

export type HealthKitSyncResult =
  | { state: 'unavailable' | 'notDetermined' }
  | { state: 'synced'; weights: number; workouts: number };

function finiteOrNull(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function toWeightPayload(sample: NativeWeightSample): HealthWeightSample | null {
  if (!Number.isFinite(sample.kg) || sample.kg < MIN_KG || sample.kg > MAX_KG) {
    return null;
  }
  return {
    externalId: sample.externalId,
    kg: Math.round(sample.kg * 1000) / 1000,
    measuredAt: new Date(sample.measuredAtMs).toISOString(),
  };
}

export function toWorkoutPayload(sample: NativeWorkoutSample): HealthWorkoutSample | null {
  if (!Number.isFinite(sample.durationS) || sample.endedAtMs < sample.startedAtMs) {
    return null;
  }
  return {
    externalId: sample.externalId,
    activityType: sample.activityType,
    startedAt: new Date(sample.startedAtMs).toISOString(),
    endedAt: new Date(sample.endedAtMs).toISOString(),
    durationS: Math.max(0, sample.durationS),
    calories: finiteOrNull(sample.calories),
    distanceM: finiteOrNull(sample.distanceM),
  };
}

function sinceFrom(cursor: string | null): number | null {
  if (!cursor) {
    return null;
  }
  const parsed = new Date(cursor).getTime();
  return Number.isFinite(parsed) ? parsed - OVERLAP_MS : null;
}

async function drain<T>(
  query: (sinceMs: number | null, limit: number) => Promise<T[]>,
  startOf: (item: T) => number,
  since: number | null,
  push: (items: T[]) => Promise<number>,
): Promise<number> {
  let sent = 0;
  let from = since;
  for (;;) {
    const page = await query(from, BATCH_SIZE);
    if (page.length === 0) {
      break;
    }
    sent += await push(page);
    const last = page[page.length - 1];
    if (page.length < BATCH_SIZE || last === undefined) {
      break;
    }
    const next = startOf(last) + 1;
    if (from !== null && next <= from) {
      break;
    }
    from = next;
  }
  return sent;
}

export function createHealthKitSyncer(source: HealthKitSource, remote: HealthKitRemote) {
  async function sync(): Promise<HealthKitSyncResult> {
    const status = await source.getAuthorizationStatus();
    if (status !== 'determined') {
      return { state: status };
    }
    const cursor = await remote.getCursor();
    const [weights, workouts] = await Promise.all([
      drain(
        source.queryWeights,
        (sample) => sample.measuredAtMs,
        sinceFrom(cursor.weightAt),
        async (page) => {
          const payload = page.map(toWeightPayload).filter((item) => item !== null);
          if (payload.length > 0) {
            await remote.push({ weights: payload, workouts: [] });
          }
          return payload.length;
        },
      ),
      drain(
        source.queryWorkouts,
        (sample) => sample.startedAtMs,
        sinceFrom(cursor.workoutAt),
        async (page) => {
          const payload = page.map(toWorkoutPayload).filter((item) => item !== null);
          if (payload.length > 0) {
            await remote.push({ weights: [], workouts: payload });
          }
          return payload.length;
        },
      ),
    ]);
    return { state: 'synced', weights, workouts };
  }

  async function connect(): Promise<HealthKitSyncResult> {
    const status = await source.requestAccess();
    if (status !== 'determined') {
      return { state: status };
    }
    return sync();
  }

  return { sync, connect };
}
