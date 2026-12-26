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

describe('HealthRepository kitchen', () => {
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
        .values({ id, name: 'Kitchen test', email: `${id}@example.com` })
        .execute();
    }
    return ids;
  }

  it('applies edits idempotently, deducts meals, rejects overspend atomically, undoes once', async () => {
    const [owner, other] = await createUsers(2);

    expect(await HealthRepository.getKitchenSnapshot(db, { userId: owner })).toEqual({
      stock: [],
      meals: [],
    });

    const newId = randomUUID();
    const newRequest = { kind: 'new', name: 'Flour', unit: 'g', amount: 500 } as const;
    const created = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: newId,
      request: newRequest,
    });
    expect(created.stock).toEqual([
      { id: expect.any(Number), name: 'Flour', unit: 'g', quantity: 500 },
    ]);
    const itemId = String(created.stock[0]!.id);

    const replay = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: newId,
      request: newRequest,
    });
    expect(replay.stock).toHaveLength(1);

    await expect(
      HealthRepository.applyKitchenEdit({
        userId: owner,
        id: randomUUID(),
        request: { kind: 'new', name: 'flour', unit: 'g', amount: 1 },
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const mealId = randomUUID();
    const meal = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: mealId,
      request: { kind: 'meal', name: 'Toast', ingredients: [{ item: itemId, amount: 125 }] },
    });
    expect(meal.stock[0]!.quantity).toBe(375);
    expect(meal.meals[0]).toMatchObject({
      id: mealId,
      label: 'Toast',
      undone: false,
      reversible: true,
      ingredients: '125 g Flour',
    });

    await expect(
      HealthRepository.applyKitchenEdit({
        userId: owner,
        id: randomUUID(),
        request: { kind: 'meal', name: 'Feast', ingredients: [{ item: itemId, amount: 999 }] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(
      (await HealthRepository.getKitchenSnapshot(db, { userId: owner })).stock[0]!.quantity,
    ).toBe(375);

    const undoRequest = { kind: 'undo', meal: mealId } as const;
    const undone = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: randomUUID(),
      request: undoRequest,
    });
    expect(undone.stock[0]!.quantity).toBe(500);
    expect(undone.meals[0]!.undone).toBe(true);

    const undoneAgain = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: randomUUID(),
      request: undoRequest,
    });
    expect(undoneAgain.stock[0]!.quantity).toBe(500);

    expect(await HealthRepository.getKitchenSnapshot(db, { userId: other })).toEqual({
      stock: [],
      meals: [],
    });
    await expect(
      HealthRepository.applyKitchenEdit({
        userId: other,
        id: randomUUID(),
        request: { kind: 'meal', name: 'Toast', ingredients: [{ item: itemId, amount: 1 }] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('restocks and counts within scope', async () => {
    const [owner] = await createUsers(1);
    const created = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: randomUUID(),
      request: { kind: 'new', name: 'Milk', unit: 'ml', amount: 750 },
    });
    const itemId = String(created.stock[0]!.id);

    const restocked = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: randomUUID(),
      request: { kind: 'restock', item: itemId, amount: 250 },
    });
    expect(restocked.stock[0]!.quantity).toBe(1000);

    const counted = await HealthRepository.applyKitchenEdit({
      userId: owner,
      id: randomUUID(),
      request: { kind: 'count', item: itemId, amount: 900 },
    });
    expect(counted.stock[0]!.quantity).toBe(900);

    await expect(
      HealthRepository.applyKitchenEdit({
        userId: owner,
        id: randomUUID(),
        request: { kind: 'restock', item: itemId, amount: 1.5 },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
