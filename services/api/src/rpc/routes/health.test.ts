import { randomUUID } from 'node:crypto';

import { pool } from '@hominem/db/core';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const session = vi.hoisted(() => ({ userId: '' }));

vi.mock('../middleware/auth', () => ({
  authMiddleware: async (
    context: { set: (key: string, value: unknown) => void },
    next: () => Promise<void>,
  ) => {
    context.set('auth', { userId: session.userId });
    await next();
  },
}));

import type { AppContext } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { healthRoutes } from './health';

const app = new Hono<AppContext>().route('/health', healthRoutes).onError(apiErrorHandler);
const symptomSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  painLevel: z.number().nullable(),
  notes: z.string().nullable(),
  resolvedAt: z.string().nullable(),
});
const appointmentSchema = z.object({
  id: z.string(),
  doctorName: z.string(),
  specialty: z.string(),
  location: z.string(),
  date: z.string(),
  time: z.string(),
  status: z.enum(['upcoming', 'completed', 'cancelled']),
});

async function signIn() {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Health', $2, true)`,
    [id, `${id}@test.dev`],
  );
  session.userId = id;
}

afterEach(async () => {
  await pool.query('DELETE FROM "user" WHERE id = $1', [session.userId]);
});

async function request(method: string, path: string, body?: object) {
  const response = await app.request(`/health${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

describe('health symptoms', () => {
  it('creates, updates, resolves, and deletes a symptom', async () => {
    await signIn();

    const created = await request('POST', '/symptoms', {
      name: 'Headache',
      description: 'Evening',
    });
    expect(created.status).toBe(201);
    const symptom = symptomSchema.parse(created.body);
    expect(symptom).toMatchObject({ name: 'Headache', description: 'Evening', painLevel: null });

    const listed = await request('GET', '/symptoms');
    expect(listed.body.symptoms).toEqual([created.body]);

    const patched = await request('PATCH', `/symptoms/${symptom.id}`, {
      painLevel: 6,
      notes: 'Started after lunch',
    });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ painLevel: 6, notes: 'Started after lunch' });

    const resolved = await request('POST', `/symptoms/${symptom.id}/resolve`);
    expect(resolved.status).toBe(200);
    expect(resolved.body.resolvedAt).toEqual(expect.any(String));

    expect(await request('DELETE', `/symptoms/${symptom.id}`)).toEqual({
      status: 200,
      body: { removed: true },
    });
    expect((await request('DELETE', `/symptoms/${symptom.id}`)).status).toBe(404);
  });
});

describe('health appointments', () => {
  it('creates, lists, updates status, and deletes an appointment', async () => {
    await signIn();

    const created = await request('POST', '/appointments', {
      doctorName: 'Dr. Patel',
      specialty: 'Dermatology',
      date: '2026-12-30',
      time: '09:30',
    });
    expect(created.status).toBe(201);
    const appointment = appointmentSchema.parse(created.body);
    expect(appointment).toMatchObject({
      doctorName: 'Dr. Patel',
      specialty: 'Dermatology',
      location: '',
      date: '2026-12-30',
      time: '09:30',
      status: 'upcoming',
    });

    const listed = await request('GET', '/appointments');
    expect(listed.body.appointments).toEqual([created.body]);

    const updated = await request('PATCH', `/appointments/${appointment.id}/status`, {
      status: 'completed',
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ id: appointment.id, status: 'completed' });

    expect(await request('DELETE', `/appointments/${appointment.id}`)).toEqual({
      status: 200,
      body: { removed: true },
    });
    expect((await request('DELETE', `/appointments/${appointment.id}`)).status).toBe(404);
  });
});

describe('healthkit routes', () => {
  it('syncs samples, lists them, and returns the cursor', async () => {
    await signIn();

    const synced = await request('POST', '/healthkit/sync', {
      weights: [{ externalId: 'w1', kg: 80.5, measuredAt: '2026-12-01T07:00:00.000Z' }],
      workouts: [],
    });
    expect(synced).toEqual({
      status: 200,
      body: { weights: 1, workouts: 0 },
    });

    const weights = await request('GET', '/healthkit/weights?limit=10');
    expect(weights.status).toBe(200);
    expect(weights.body.weights).toHaveLength(1);
    expect(weights.body.weights[0]).toMatchObject({
      kg: 80.5,
      measuredAt: '2026-12-01T07:00:00.000Z',
    });

    const cursor = await request('GET', '/healthkit/cursor');
    expect(cursor).toEqual({
      status: 200,
      body: { weightAt: '2026-12-01T07:00:00.000Z', workoutAt: null },
    });
  });
});
