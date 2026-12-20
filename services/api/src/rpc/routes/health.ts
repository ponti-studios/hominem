import { db } from '@hominem/db/core';
import {
  getHealthKitCursor,
  HealthRepository,
  listHealthWeights,
  listHealthWorkouts,
  syncHealthKit,
} from '@hominem/db/health';
import { Hono } from 'hono';

import {
  AppointmentStatusInputSchema,
  CreateAppointmentInputSchema,
  CreateSymptomInputSchema,
  HealthKitListQuerySchema,
  HealthKitSyncInputSchema,
  HealthParamSchema,
  KitchenApplyInputSchema,
  UpdateSymptomInputSchema,
} from '../../schemas/health.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Health domain routes. Repository DTOs are returned directly; the repository enforces owner
// scoping on every mutation.
//
// Health is a first-class Hominem domain (the standalone Health app was folded in). Symptoms,
// visits and kitchen stock/meals live in Postgres, owned per user; Omiro has the screens and web
// will follow the Finance/Career registry pattern in apps/web/app/domains.tsx.
// - Kitchen is single-owner (`owner_userId` scopes every query). Household sharing is undecided.
//   Kitchen apply is idempotent by client UUID, takes an advisory lock, supports meal deduct/undo,
//   and validates whole units unless packs.
// - Symptoms/visits/kitchen are personal record-keeping, separate from the wearable tables
//   (`app.health_observations`, `health_activities`, `health_profiles`, `health_supplements`) that
//   back the MCP health summaries. Whether symptoms become observations is an open question.
// - Apple Health sync (weight, workouts) is where the two meet. Weight is a `health_observations`
//   row (kg) and a workout a `health_activities` row (`duration_s`, `calories`, `distance_m`), both
//   with `source = 'apple_health'`. The HealthKit sample UUID is stored as `external_id` under a
//   unique partial index on (owner, source, external_id), so re-syncing updates instead of
//   duplicating. A sync request carries at most 500 weights and 500 workouts. HealthKit is
//   read-only (Omiro never writes to Health), samples deleted in Health stay on the server, and
//   there's no background delivery: it syncs when Health or Body opens.
// - MCP: the `health:read` scope exists (src/scopes.ts); there are no MCP tools for symptoms,
//   visits or kitchen.
export const healthRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .get('/symptoms', async (c) => {
    const userId = c.get('auth')!.userId;
    const symptoms = await HealthRepository.listSymptoms(db, { userId });
    return c.json({ symptoms });
  })
  .post('/symptoms', zValidator('json', CreateSymptomInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');
    const symptom = await HealthRepository.createSymptom(db, {
      userId,
      name: input.name,
      description: input.description ?? null,
    });
    return c.json(symptom, 201);
  })
  .patch(
    '/symptoms/:id',
    zValidator('param', HealthParamSchema),
    zValidator('json', UpdateSymptomInputSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const { id } = c.req.valid('param');
      const input = c.req.valid('json');
      const symptom = await HealthRepository.updateSymptom(db, {
        userId,
        id,
        painLevel: input.painLevel,
        notes: input.notes,
      });
      return c.json(symptom);
    },
  )
  .post('/symptoms/:id/resolve', zValidator('param', HealthParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id } = c.req.valid('param');
    const symptom = await HealthRepository.resolveSymptom(db, { userId, id });
    return c.json(symptom);
  })
  .delete('/symptoms/:id', zValidator('param', HealthParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id } = c.req.valid('param');
    await HealthRepository.removeSymptom(db, { userId, id });
    return c.json({ removed: true });
  })
  .get('/appointments', async (c) => {
    const userId = c.get('auth')!.userId;
    const appointments = await HealthRepository.listAppointments(db, { userId });
    return c.json({ appointments });
  })
  .post('/appointments', zValidator('json', CreateAppointmentInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');
    const appointment = await HealthRepository.createAppointment(db, {
      userId,
      doctorName: input.doctorName,
      specialty: input.specialty ?? '',
      location: input.location ?? '',
      date: input.date,
      time: input.time,
      notes: input.notes ?? null,
    });
    return c.json(appointment, 201);
  })
  .patch(
    '/appointments/:id/status',
    zValidator('param', HealthParamSchema),
    zValidator('json', AppointmentStatusInputSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const { id } = c.req.valid('param');
      const { status } = c.req.valid('json');
      const appointment = await HealthRepository.setAppointmentStatus(db, { userId, id, status });
      return c.json(appointment);
    },
  )
  .delete('/appointments/:id', zValidator('param', HealthParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id } = c.req.valid('param');
    await HealthRepository.removeAppointment(db, { userId, id });
    return c.json({ removed: true });
  })
  .get('/kitchen', async (c) => {
    const userId = c.get('auth')!.userId;
    const snapshot = await HealthRepository.getKitchenSnapshot(db, { userId });
    return c.json(snapshot);
  })
  .post('/kitchen/apply', zValidator('json', KitchenApplyInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');
    const snapshot = await HealthRepository.applyKitchenEdit({
      userId,
      id: input.id,
      request: input.request,
    });
    return c.json(snapshot);
  })
  .get('/healthkit/cursor', async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await getHealthKitCursor(db, { userId }));
  })
  .post('/healthkit/sync', zValidator('json', HealthKitSyncInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { weights, workouts } = c.req.valid('json');
    return c.json(await syncHealthKit({ userId, weights, workouts }));
  })
  .get('/healthkit/weights', zValidator('query', HealthKitListQuerySchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { limit } = c.req.valid('query');
    return c.json({ weights: await listHealthWeights(db, { userId, limit }) });
  })
  .get('/healthkit/workouts', zValidator('query', HealthKitListQuerySchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { limit } = c.req.valid('query');
    return c.json({ workouts: await listHealthWorkouts(db, { userId, limit }) });
  });
