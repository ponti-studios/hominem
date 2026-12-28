import { Hono } from 'hono';

import {
  createHealthAppointment,
  createHealthSymptom,
  deleteHealthAppointment,
  deleteHealthSymptom,
  getHealthKitCursor,
  listHealthAppointments,
  listHealthKitWeights,
  listHealthKitWorkouts,
  listHealthSymptoms,
  resolveHealthSymptom,
  setHealthAppointmentStatus,
  syncHealthKit,
  updateHealthSymptom,
} from '../../application/health.service';
import {
  AppointmentStatusInputSchema,
  CreateAppointmentInputSchema,
  CreateSymptomInputSchema,
  HealthKitListQuerySchema,
  HealthKitSyncInputSchema,
  HealthParamSchema,
  UpdateSymptomInputSchema,
} from '../../schemas/health.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';
import { kitchenRoutes } from './health.kitchen';

// Thin adapter: validate HTTP input, call the health application service, return its DTOs.
// Health is a first-class Hominem domain (the standalone Health app was folded in). Symptoms,
// visits and kitchen stock/meals live in Postgres, owned per user; Omiro has the screens and web
// will follow the Finance/Career registry pattern in apps/web/app/domains.tsx.
// - Kitchen is single-owner (`owner_userId` scopes every query). Household sharing is undecided.
//   Kitchen writes take an advisory lock. Adding, recounting and restocking need an
//   `Idempotency-Key`; a meal's ID comes from the client, so a repeated PUT logs one meal.
//   Quantities are whole numbers unless the unit is packs.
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
    const symptoms = await listHealthSymptoms(c.get('auth')!.userId);
    return c.json({ symptoms });
  })
  .post('/symptoms', zValidator('json', CreateSymptomInputSchema), async (c) => {
    const symptom = await createHealthSymptom(c.get('auth')!.userId, c.req.valid('json'));
    return c.json(symptom, 201);
  })
  .patch(
    '/symptoms/:id',
    zValidator('param', HealthParamSchema),
    zValidator('json', UpdateSymptomInputSchema),
    async (c) => {
      const { id } = c.req.valid('param');
      const symptom = await updateHealthSymptom(c.get('auth')!.userId, id, c.req.valid('json'));
      return c.json(symptom);
    },
  )
  .post('/symptoms/:id/resolve', zValidator('param', HealthParamSchema), async (c) => {
    const symptom = await resolveHealthSymptom(c.get('auth')!.userId, c.req.valid('param').id);
    return c.json(symptom);
  })
  .delete('/symptoms/:id', zValidator('param', HealthParamSchema), async (c) => {
    await deleteHealthSymptom(c.get('auth')!.userId, c.req.valid('param').id);
    return c.json({ removed: true });
  })
  .get('/appointments', async (c) => {
    const appointments = await listHealthAppointments(c.get('auth')!.userId);
    return c.json({ appointments });
  })
  .post('/appointments', zValidator('json', CreateAppointmentInputSchema), async (c) => {
    const appointment = await createHealthAppointment(c.get('auth')!.userId, c.req.valid('json'));
    return c.json(appointment, 201);
  })
  .patch(
    '/appointments/:id/status',
    zValidator('param', HealthParamSchema),
    zValidator('json', AppointmentStatusInputSchema),
    async (c) => {
      const { id } = c.req.valid('param');
      const { status } = c.req.valid('json');
      const appointment = await setHealthAppointmentStatus(c.get('auth')!.userId, id, status);
      return c.json(appointment);
    },
  )
  .delete('/appointments/:id', zValidator('param', HealthParamSchema), async (c) => {
    await deleteHealthAppointment(c.get('auth')!.userId, c.req.valid('param').id);
    return c.json({ removed: true });
  })
  .route('/kitchen', kitchenRoutes)
  .get('/healthkit/cursor', async (c) => {
    return c.json(await getHealthKitCursor(c.get('auth')!.userId));
  })
  .post('/healthkit/sync', zValidator('json', HealthKitSyncInputSchema), async (c) => {
    const { weights, workouts } = c.req.valid('json');
    return c.json(await syncHealthKit(c.get('auth')!.userId, { weights, workouts }));
  })
  .get('/healthkit/weights', zValidator('query', HealthKitListQuerySchema), async (c) => {
    const { limit } = c.req.valid('query');
    return c.json({ weights: await listHealthKitWeights(c.get('auth')!.userId, limit) });
  })
  .get('/healthkit/workouts', zValidator('query', HealthKitListQuerySchema), async (c) => {
    const { limit } = c.req.valid('query');
    return c.json({ workouts: await listHealthKitWorkouts(c.get('auth')!.userId, limit) });
  });
