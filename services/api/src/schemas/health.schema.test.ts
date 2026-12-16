import { describe, expect, it } from 'vitest';

import { HealthKitListQuerySchema, HealthKitSyncInputSchema } from './health.schema';

const weight = { externalId: 'w1', kg: 80.2, measuredAt: '2026-12-15T07:00:00.000Z' };
const workout = {
  externalId: 'a1',
  activityType: 'running',
  startedAt: '2026-12-15T06:00:00.000Z',
  endedAt: '2026-12-15T06:30:00.000Z',
  durationS: 1800,
  calories: 310,
  distanceM: 5000,
};

describe('HealthKitSyncInputSchema', () => {
  it('accepts weights, workouts and an empty batch', () => {
    expect(
      HealthKitSyncInputSchema.safeParse({ weights: [weight], workouts: [workout] }).success,
    ).toBe(true);
    expect(HealthKitSyncInputSchema.safeParse({ weights: [], workouts: [] }).success).toBe(true);
  });

  it('accepts a null calories and distance', () => {
    const result = HealthKitSyncInputSchema.safeParse({
      weights: [],
      workouts: [{ ...workout, calories: null, distanceM: null }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects implausible weights, which usually mean a unit mix-up', () => {
    for (const kg of [0, -3, 701, 80_000]) {
      expect(
        HealthKitSyncInputSchema.safeParse({ weights: [{ ...weight, kg }], workouts: [] }).success,
        String(kg),
      ).toBe(false);
    }
  });

  it('rejects a workout that ends before it starts', () => {
    const result = HealthKitSyncInputSchema.safeParse({
      weights: [],
      workouts: [{ ...workout, endedAt: '2026-12-15T05:00:00.000Z' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects blank ids and non-ISO times', () => {
    expect(
      HealthKitSyncInputSchema.safeParse({
        weights: [{ ...weight, externalId: ' ' }],
        workouts: [],
      }).success,
    ).toBe(false);
    expect(
      HealthKitSyncInputSchema.safeParse({
        weights: [{ ...weight, measuredAt: 'yesterday' }],
        workouts: [],
      }).success,
    ).toBe(false);
  });

  it('caps a batch at 500 per kind', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ ...weight, externalId: `w${i}` }));
    expect(HealthKitSyncInputSchema.safeParse({ weights: many(500), workouts: [] }).success).toBe(
      true,
    );
    expect(HealthKitSyncInputSchema.safeParse({ weights: many(501), workouts: [] }).success).toBe(
      false,
    );
  });
});

describe('HealthKitListQuerySchema', () => {
  it('defaults and coerces the limit, and bounds it', () => {
    expect(HealthKitListQuerySchema.parse({}).limit).toBe(60);
    expect(HealthKitListQuerySchema.parse({ limit: '90' }).limit).toBe(90);
    expect(HealthKitListQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(HealthKitListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });
});
