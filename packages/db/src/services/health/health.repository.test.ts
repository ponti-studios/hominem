import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { authDb, db } from '../../db';
import { NotFoundError, ValidationError } from '../../errors';
import { HealthRepository } from './health.repository';

describe('HealthRepository symptoms', () => {
  const users: string[] = [];

  afterEach(async () => {
    for (const id of users.splice(0))
      await authDb.deleteFrom('user').where('id', '=', id).execute();
  });

  async function createUsers(count: number): Promise<string[]> {
    const ids = Array.from({ length: count }, () => randomUUID());
    users.push(...ids);
    for (const id of ids) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Health test', email: `${id}@example.com` })
        .execute();
    }
    return ids;
  }

  it('creates, lists owner-scoped, updates and resolves', async () => {
    const [owner, other] = await createUsers(2);

    const symptom = await HealthRepository.createSymptom(db, { userId: owner, name: 'Headache' });
    expect(symptom).toMatchObject({
      userId: owner,
      name: 'Headache',
      painLevel: null,
      resolvedAt: null,
    });

    expect((await HealthRepository.listSymptoms(db, { userId: owner })).map((s) => s.id)).toEqual([
      symptom.id,
    ]);
    expect(await HealthRepository.listSymptoms(db, { userId: other })).toEqual([]);

    const updated = await HealthRepository.updateSymptom(db, {
      userId: owner,
      id: symptom.id,
      painLevel: 5,
      notes: 'better after water',
    });
    expect(updated).toMatchObject({ painLevel: 5, notes: 'better after water' });

    await expect(
      HealthRepository.updateSymptom(db, { userId: other, id: symptom.id, painLevel: 9 }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const resolved = await HealthRepository.resolveSymptom(db, { userId: owner, id: symptom.id });
    expect(resolved.resolvedAt).not.toBeNull();
    const resolvedAgain = await HealthRepository.resolveSymptom(db, {
      userId: owner,
      id: symptom.id,
    });
    expect(resolvedAgain.resolvedAt).toBe(resolved.resolvedAt);
  });

  it('rejects invalid pain levels and removes only within scope', async () => {
    const [owner, other] = await createUsers(2);
    const symptom = await HealthRepository.createSymptom(db, { userId: owner, name: 'Neck ache' });

    await expect(
      HealthRepository.updateSymptom(db, { userId: owner, id: symptom.id, painLevel: 11 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      HealthRepository.removeSymptom(db, { userId: other, id: symptom.id }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await HealthRepository.removeSymptom(db, { userId: owner, id: symptom.id });
    expect(await HealthRepository.listSymptoms(db, { userId: owner })).toEqual([]);
  });
});

describe('HealthRepository appointments', () => {
  const users: string[] = [];

  afterEach(async () => {
    for (const id of users.splice(0))
      await authDb.deleteFrom('user').where('id', '=', id).execute();
  });

  async function createUsers(count: number): Promise<string[]> {
    const ids = Array.from({ length: count }, () => randomUUID());
    users.push(...ids);
    for (const id of ids) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Health test', email: `${id}@example.com` })
        .execute();
    }
    return ids;
  }

  it('round-trips date/time and changes status within scope', async () => {
    const [owner, other] = await createUsers(2);

    const appointment = await HealthRepository.createAppointment(db, {
      userId: owner,
      doctorName: 'Dr. Patel',
      specialty: 'GP',
      location: 'Clinic',
      date: '2026-12-20',
      time: '09:30',
    });
    expect(appointment).toMatchObject({
      doctorName: 'Dr. Patel',
      date: '2026-12-20',
      time: '09:30',
      status: 'upcoming',
    });
    expect(await HealthRepository.listAppointments(db, { userId: other })).toEqual([]);

    const cancelled = await HealthRepository.setAppointmentStatus(db, {
      userId: owner,
      id: appointment.id,
      status: 'cancelled',
    });
    expect(cancelled.status).toBe('cancelled');
    await expect(
      HealthRepository.setAppointmentStatus(db, {
        userId: other,
        id: appointment.id,
        status: 'completed',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
