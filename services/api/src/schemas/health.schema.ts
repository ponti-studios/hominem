import { z } from 'zod';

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
  status: z.enum(['upcoming', 'completed', 'cancelled']),
});

const kitchenUnitSchema = z.enum(['g', 'ml', 'each', 'packs']);
const kitchenAmountSchema = z.number().nonnegative().max(1_000_000_000);
const kitchenItemIdSchema = z.string().regex(/^\d{1,9}$/);

const KitchenEditRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('new'),
    name: z.string().trim().min(1).max(100),
    unit: kitchenUnitSchema,
    amount: kitchenAmountSchema,
  }),
  z.object({
    kind: z.enum(['restock', 'count']),
    item: kitchenItemIdSchema,
    amount: kitchenAmountSchema,
  }),
  z.object({
    kind: z.literal('meal'),
    name: z.string().trim().min(1).max(100),
    ingredients: z
      .array(z.object({ item: kitchenItemIdSchema, amount: kitchenAmountSchema }))
      .min(1)
      .max(20),
  }),
  z.object({ kind: z.literal('undo'), meal: z.string().min(1) }),
]);

export const KitchenApplyInputSchema = z.object({
  id: z.uuid(),
  request: KitchenEditRequestSchema,
});

// ── Apple Health sync ───────────────────────────────────────────────

const SYNC_BATCH_MAX = 500;
const isoInstantSchema = z.iso.datetime({ offset: true });
const externalIdSchema = z.string().trim().min(1).max(100);

const HealthKitWeightSampleSchema = z.object({
  externalId: externalIdSchema,
  // Wide enough for any real person, tight enough to reject unit mix-ups.
  kg: z.number().min(1).max(700),
  measuredAt: isoInstantSchema,
});

const HealthKitWorkoutSampleSchema = z
  .object({
    externalId: externalIdSchema,
    activityType: z.string().trim().min(1).max(60),
    startedAt: isoInstantSchema,
    endedAt: isoInstantSchema,
    durationS: z.number().min(0).max(172_800),
    calories: z.number().min(0).max(100_000).nullable(),
    distanceM: z.number().min(0).max(10_000_000).nullable(),
  })
  .refine((sample) => new Date(sample.endedAt) >= new Date(sample.startedAt), {
    message: 'endedAt must be on or after startedAt.',
    path: ['endedAt'],
  });

export const HealthKitSyncInputSchema = z.object({
  weights: z.array(HealthKitWeightSampleSchema).max(SYNC_BATCH_MAX),
  workouts: z.array(HealthKitWorkoutSampleSchema).max(SYNC_BATCH_MAX),
});

export const HealthKitListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60),
});
