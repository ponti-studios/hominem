// The one definition of every health shape. Repositories return these, the API validates input
// with these schemas, and the apps get the same types through the RPC client. This file holds
// no database code, so anything may import it.
import { z } from 'zod';

export const APPOINTMENT_STATUSES = ['upcoming', 'completed', 'cancelled'] as const;
export const KITCHEN_UNITS = ['g', 'ml', 'each', 'packs'] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type KitchenUnit = (typeof KITCHEN_UNITS)[number];

export interface HealthSymptom {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  painLevel: number | null;
  notes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HealthAppointment {
  id: string;
  userId: string;
  doctorName: string;
  specialty: string;
  location: string;
  date: string;
  time: string;
  status: AppointmentStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KitchenStock {
  id: number;
  name: string;
  unit: KitchenUnit;
  quantity: number;
}

export interface KitchenMeal {
  id: string;
  label: string;
  at: string;
  undone: boolean;
  reversible: boolean;
  ingredients: string;
}

export interface KitchenSnapshot {
  stock: KitchenStock[];
  meals: KitchenMeal[];
}

export interface HealthWeight {
  id: string;
  kg: number;
  measuredAt: string;
}

export interface HealthWorkout {
  id: string;
  activityType: string;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  calories: number | null;
  distanceM: number | null;
}

// ── Kitchen edits ───────────────────────────────────────────────────

const kitchenAmountSchema = z.number().nonnegative().max(1_000_000_000);
const kitchenItemIdSchema = z.string().regex(/^\d{1,9}$/);

export const KitchenEditRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('new'),
    name: z.string().trim().min(1).max(100),
    unit: z.enum(KITCHEN_UNITS),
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

export type KitchenEditRequest = z.output<typeof KitchenEditRequestSchema>;

// ── Apple Health samples ────────────────────────────────────────────

const isoInstantSchema = z.iso.datetime({ offset: true });
const externalIdSchema = z.string().trim().min(1).max(100);

export const HealthWeightSampleSchema = z.object({
  externalId: externalIdSchema,
  // Wide enough for any real person, tight enough to reject unit mix-ups.
  kg: z.number().min(1).max(700),
  measuredAt: isoInstantSchema,
});

export const HealthWorkoutSampleSchema = z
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

export type HealthWeightSample = z.output<typeof HealthWeightSampleSchema>;
export type HealthWorkoutSample = z.output<typeof HealthWorkoutSampleSchema>;
