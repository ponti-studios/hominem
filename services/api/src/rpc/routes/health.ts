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

// Health domain routes (docs/tasks/health-domain.md). Repository DTOs are
// returned directly; the repository enforces owner scoping on every mutation.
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
