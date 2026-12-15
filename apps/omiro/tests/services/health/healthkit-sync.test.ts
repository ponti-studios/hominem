import { describe, expect, it, vi } from 'vitest';

import type { NativeWeightSample, NativeWorkoutSample } from '~/modules/omiro-health';
import {
  createHealthKitSyncer,
  toWeightPayload,
  toWorkoutPayload,
  type HealthKitRemote,
  type HealthKitSource,
} from '~/services/health/healthkit-sync';

const DAY = 86_400_000;

function weight(id: string, kg: number, ms: number): NativeWeightSample {
  return { externalId: id, kg, measuredAtMs: ms };
}

function run(id: string, startedAtMs: number, overrides: Partial<NativeWorkoutSample> = {}) {
  return {
    externalId: id,
    activityType: 'running',
    startedAtMs,
    endedAtMs: startedAtMs + 1_800_000,
    durationS: 1800,
    calories: 300,
    distanceM: 5000,
    ...overrides,
  } satisfies NativeWorkoutSample;
}

function setup(
  options: {
    status?: 'unavailable' | 'notDetermined' | 'determined';
    weights?: NativeWeightSample[];
    workouts?: NativeWorkoutSample[];
    cursor?: { weightAt: string | null; workoutAt: string | null };
  } = {},
) {
  const status = options.status ?? 'determined';
  const source = {
    getAuthorizationStatus: vi.fn(async () => status),
    requestAccess: vi.fn(async () => (status === 'unavailable' ? status : ('determined' as const))),
    queryWeights: vi.fn(async (_since: number | null, _limit: number) => options.weights ?? []),
    queryWorkouts: vi.fn(async (_since: number | null, _limit: number) => options.workouts ?? []),
  } satisfies HealthKitSource;
  const remote = {
    getCursor: vi.fn(async () => options.cursor ?? { weightAt: null, workoutAt: null }),
    push: vi.fn(async () => undefined),
  } satisfies HealthKitRemote;
  return { source, remote, syncer: createHealthKitSyncer(source, remote) };
}

describe('createHealthKitSyncer', () => {
  it('does nothing until the permission sheet has been shown', async () => {
    const { syncer, source, remote } = setup({ status: 'notDetermined' });
    expect(await syncer.sync()).toEqual({ state: 'notDetermined' });
    expect(source.queryWeights).not.toHaveBeenCalled();
    expect(remote.push).not.toHaveBeenCalled();
  });

  it('reports unavailable devices', async () => {
    const { syncer } = setup({ status: 'unavailable' });
    expect(await syncer.sync()).toEqual({ state: 'unavailable' });
    expect(await syncer.connect()).toEqual({ state: 'unavailable' });
  });

  it('reads all history on a first sync and pushes it', async () => {
    const { syncer, source, remote } = setup({
      weights: [weight('w1', 80, 1_000_000)],
      workouts: [run('a1', 2_000_000)],
    });
    expect(await syncer.sync()).toEqual({ state: 'synced', weights: 1, workouts: 1 });
    expect(source.queryWeights).toHaveBeenCalledWith(null, 500);
    expect(source.queryWorkouts).toHaveBeenCalledWith(null, 500);
    expect(remote.push).toHaveBeenCalledWith({
      weights: [{ externalId: 'w1', kg: 80, measuredAt: new Date(1_000_000).toISOString() }],
      workouts: [],
    });
  });

  it('re-reads a week before the newest synced sample', async () => {
    const cursorAt = new Date(30 * DAY).toISOString();
    const { syncer, source } = setup({ cursor: { weightAt: cursorAt, workoutAt: cursorAt } });
    await syncer.sync();
    expect(source.queryWeights).toHaveBeenCalledWith(23 * DAY, 500);
    expect(source.queryWorkouts).toHaveBeenCalledWith(23 * DAY, 500);
  });

  it('pages through a long history', async () => {
    const full = Array.from({ length: 500 }, (_, index) => weight(`w${index}`, 80, 1000 + index));
    const tail = [weight('last', 79, 5000)];
    const { syncer, source, remote } = setup();
    source.queryWeights.mockResolvedValueOnce(full).mockResolvedValueOnce(tail);
    const result = await syncer.sync();
    expect(result).toEqual({ state: 'synced', weights: 501, workouts: 0 });
    expect(source.queryWeights).toHaveBeenNthCalledWith(2, 1000 + 499 + 1, 500);
    expect(remote.push).toHaveBeenCalledTimes(2);
  });

  it('stops when a full page cannot move the window', async () => {
    const stuck = Array.from({ length: 500 }, (_, index) => weight(`w${index}`, 80, 1000));
    const { syncer, source } = setup({
      cursor: { weightAt: new Date(1000 + 7 * DAY).toISOString(), workoutAt: null },
    });
    source.queryWeights.mockResolvedValue(stuck);
    await syncer.sync();
    expect(source.queryWeights.mock.calls.length).toBeLessThan(5);
  });

  it('drops samples the server would reject instead of failing the batch', async () => {
    const { syncer, remote } = setup({
      weights: [weight('ok', 80, 1000), weight('zero', 0, 2000), weight('nan', Number.NaN, 3000)],
      workouts: [run('ok', 1000), run('backwards', 5000, { endedAtMs: 1 })],
    });
    expect(await syncer.sync()).toEqual({ state: 'synced', weights: 1, workouts: 1 });
    expect(remote.push).toHaveBeenCalledTimes(2);
  });

  it('connect asks for access first, then syncs', async () => {
    const { syncer, source } = setup({ status: 'notDetermined', weights: [weight('w1', 80, 1)] });
    source.getAuthorizationStatus.mockResolvedValue('determined');
    const result = await syncer.connect();
    expect(source.requestAccess).toHaveBeenCalled();
    expect(result).toEqual({ state: 'synced', weights: 1, workouts: 0 });
  });
});

describe('payload mapping', () => {
  it('rounds weight and converts times to ISO', () => {
    expect(toWeightPayload(weight('w', 80.123456, 0))).toEqual({
      externalId: 'w',
      kg: 80.123,
      measuredAt: '1970-01-01T00:00:00.000Z',
    });
  });

  it('nulls non-finite calories and distance', () => {
    const payload = toWorkoutPayload(run('a', 0, { calories: Number.NaN, distanceM: null }));
    expect(payload).toMatchObject({ calories: null, distanceM: null, durationS: 1800 });
  });
});
