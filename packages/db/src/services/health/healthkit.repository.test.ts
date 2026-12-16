import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { authDb } from '../../db';
import { db } from '../../db';
import {
  getHealthKitCursor,
  listHealthWeights,
  listHealthWorkouts,
  syncHealthKit,
} from './healthkit.repository';

describe('HealthKit repository', () => {
  const users: string[] = [];

  afterEach(async () => {
    for (const id of users.splice(0)) {
      await authDb.deleteFrom('user').where('id', '=', id).execute();
    }
  });

  async function createUser(): Promise<string> {
    const id = randomUUID();
    users.push(id);
    await authDb
      .insertInto('user')
      .values({ id, name: 'HealthKit test', email: `${id}@example.com` })
      .execute();
    return id;
  }

  const workout = (externalId: string, startedAt: string, calories: number | null = 320) => ({
    externalId,
    activityType: 'running',
    startedAt,
    endedAt: new Date(new Date(startedAt).getTime() + 1_800_000).toISOString(),
    durationS: 1800,
    calories,
    distanceM: 5000,
  });

  it('writes weights and workouts, and lists them newest first', async () => {
    const userId = await createUser();
    const result = await syncHealthKit({
      userId,
      weights: [
        { externalId: 'w1', kg: 80.5, measuredAt: '2026-12-01T07:00:00.000Z' },
        { externalId: 'w2', kg: 80.1, measuredAt: '2026-12-08T07:00:00.000Z' },
      ],
      workouts: [
        workout('a1', '2026-12-02T06:00:00.000Z'),
        workout('a2', '2026-12-09T06:00:00.000Z'),
      ],
    });
    expect(result).toEqual({ weights: 2, workouts: 2 });

    const weights = await listHealthWeights(db, { userId, limit: 10 });
    expect(weights.map((entry) => entry.kg)).toEqual([80.1, 80.5]);
    const workouts = await listHealthWorkouts(db, { userId, limit: 10 });
    expect(workouts.map((entry) => entry.startedAt)).toEqual([
      '2026-12-09T06:00:00.000Z',
      '2026-12-02T06:00:00.000Z',
    ]);
    expect(workouts[0]).toMatchObject({
      activityType: 'running',
      durationS: 1800,
      calories: 320,
      distanceM: 5000,
    });
  });

  it('re-syncing the same sample updates it instead of duplicating', async () => {
    const userId = await createUser();
    await syncHealthKit({
      userId,
      weights: [{ externalId: 'w1', kg: 80, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [workout('a1', '2026-12-02T06:00:00.000Z', null)],
    });
    await syncHealthKit({
      userId,
      weights: [{ externalId: 'w1', kg: 79.4, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [workout('a1', '2026-12-02T06:00:00.000Z', 410)],
    });
    const weights = await listHealthWeights(db, { userId, limit: 10 });
    expect(weights).toHaveLength(1);
    expect(weights[0]?.kg).toBe(79.4);
    const workouts = await listHealthWorkouts(db, { userId, limit: 10 });
    expect(workouts).toHaveLength(1);
    expect(workouts[0]?.calories).toBe(410);
  });

  it('keeps users apart even when sample ids collide', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await syncHealthKit({
      userId: a,
      weights: [{ externalId: 'same', kg: 70, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [],
    });
    await syncHealthKit({
      userId: b,
      weights: [{ externalId: 'same', kg: 90, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [],
    });
    expect((await listHealthWeights(db, { userId: a, limit: 10 }))[0]?.kg).toBe(70);
    expect((await listHealthWeights(db, { userId: b, limit: 10 }))[0]?.kg).toBe(90);
  });

  it('an empty batch writes nothing and the cursor is null until something syncs', async () => {
    const userId = await createUser();
    expect(await syncHealthKit({ userId, weights: [], workouts: [] })).toEqual({
      weights: 0,
      workouts: 0,
    });
    expect(await getHealthKitCursor(db, { userId })).toEqual({ weightAt: null, workoutAt: null });
    await syncHealthKit({
      userId,
      weights: [{ externalId: 'w1', kg: 80, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [workout('a1', '2026-12-02T06:00:00.000Z')],
    });
    expect(await getHealthKitCursor(db, { userId })).toEqual({
      weightAt: '2026-12-01T07:00:00.000Z',
      workoutAt: '2026-12-02T06:00:00.000Z',
    });
  });
});
