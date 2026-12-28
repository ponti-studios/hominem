import {
  APPOINTMENT_STATUSES,
  HealthWeightSampleSchema,
  KitchenItemIdSchema,
  HealthWorkoutSampleSchema,
  KitchenRecountSchema,
  KitchenRestockSchema,
  NewKitchenItemSchema,
  NewKitchenMealSchema,
} from '@hominem/db/health/contracts';
import { z } from 'zod';

export { KitchenRecountSchema, KitchenRestockSchema, NewKitchenItemSchema, NewKitchenMealSchema };

function isIsoDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected an ISO date (YYYY-MM-DD).')
  .refine(isIsoDate, 'Invalid ISO date.');

const limitSchema = z.number().int().min(1).max(50);

function fromBeforeTo(value: { from?: string; to?: string }, context: z.RefinementCtx) {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'from must be on or before to.',
      path: ['to'],
    });
  }
}

// ── health_daily_summary ────────────────────────────────────────────

const healthDailyMetricSchema = z.object({
  date: z.string(),
  steps: z.number().int().nullable(),
  distanceM: z.number().nullable(),
  caloriesTotal: z.number().nullable(),
  elevationM: z.number().nullable(),
  source: z.string().nullable(),
});

export const healthDailySummaryInputSchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    limit: limitSchema.default(30),
  })
  .superRefine(fromBeforeTo);

export const healthDailySummaryOutputSchema = z.object({
  from: isoDateSchema.nullable(),
  to: isoDateSchema.nullable(),
  days: z.array(healthDailyMetricSchema),
  count: z.number().int().min(0),
});

// ── health_recent_workouts ──────────────────────────────────────────

const healthWorkoutSchema = z.object({
  id: z.string(),
  activityType: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  durationS: z.number().int().nullable(),
  calories: z.number().nullable(),
  distanceM: z.number().nullable(),
  avgHeartRate: z.number().nullable(),
  minHeartRate: z.number().nullable(),
  maxHeartRate: z.number().nullable(),
  steps: z.number().int().nullable(),
  source: z.string(),
});

export const healthRecentWorkoutsInputSchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    limit: limitSchema.default(20),
  })
  .superRefine(fromBeforeTo);

export const healthRecentWorkoutsOutputSchema = z.object({
  workouts: z.array(healthWorkoutSchema),
  count: z.number().int().min(0),
});

// ── health_sleep_summary ────────────────────────────────────────────

const healthSleepSessionSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  endedAt: z.string(),
  totalSleepS: z.number().int().nullable(),
  deepSleepS: z.number().int().nullable(),
  lightSleepS: z.number().int().nullable(),
  remSleepS: z.number().int().nullable(),
  awakeS: z.number().int().nullable(),
  avgHeartRate: z.number().nullable(),
  minHeartRate: z.number().nullable(),
  maxHeartRate: z.number().nullable(),
  wakeUpCount: z.number().int().nullable(),
  source: z.string(),
});

export const healthSleepSummaryInputSchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    limit: limitSchema.default(20),
  })
  .superRefine(fromBeforeTo);

export const healthSleepSummaryOutputSchema = z.object({
  sessions: z.array(healthSleepSessionSchema),
  count: z.number().int().min(0),
});

export type HealthDailySummaryOutput = z.output<typeof healthDailySummaryOutputSchema>;
export type HealthRecentWorkoutsOutput = z.output<typeof healthRecentWorkoutsOutputSchema>;
export type HealthSleepSummaryOutput = z.output<typeof healthSleepSummaryOutputSchema>;

// ── Symptoms, visits, kitchen (see the header of rpc/routes/health.ts) ──
// The wearable-metrics schemas above are a separate concern (observations/
// activities); these cover the personal record-keeping side.

export const HealthParamSchema = z.object({ id: z.uuid() });

export const CreateSymptomInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
});

export const UpdateSymptomInputSchema = z
  .object({
    painLevel: z.number().int().min(1).max(10).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
  })
  .refine((data) => data.painLevel !== undefined || data.notes !== undefined, {
    message: 'Provide a pain level or notes to update',
  });

export const CreateAppointmentInputSchema = z.object({
  doctorName: z.string().trim().min(1).max(200),
  specialty: z.string().trim().max(200).optional(),
  location: z.string().trim().max(300).optional(),
  date: isoDateSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().max(5000).nullable().optional(),
});

export const AppointmentStatusInputSchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES),
});

export const IdempotencyKeySchema = z.object({ 'idempotency-key': z.uuid() });
export const KitchenItemParamSchema = z.object({ id: KitchenItemIdSchema });
export const KitchenMealParamSchema = z.object({ id: z.uuid() });
// Meals imported from the old Health app have IDs that are not UUIDs.
export const KitchenPastMealParamSchema = z.object({ id: z.string().min(1) });

// ── Apple Health sync ───────────────────────────────────────────────

const SYNC_BATCH_MAX = 500;

export const HealthKitSyncInputSchema = z.object({
  weights: z.array(HealthWeightSampleSchema).max(SYNC_BATCH_MAX),
  workouts: z.array(HealthWorkoutSampleSchema).max(SYNC_BATCH_MAX),
});

export const HealthKitListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60),
});
