import type { Selectable } from 'kysely';

import { NotFoundError, ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppHealthSymptoms } from '../../types/database';
import type { HealthSymptom } from './health.contracts';
import { toIso } from './values';

type SymptomRow = Selectable<AppHealthSymptoms>;

function toSymptomDto(row: SymptomRow): HealthSymptom {
  return {
    id: row.id,
    userId: row.ownerUserid,
    name: row.name,
    description: row.description,
    painLevel: row.painLevel,
    notes: row.notes,
    resolvedAt: row.resolvedAt ? toIso(row.resolvedAt) : null,
    createdAt: toIso(row.createdat),
    updatedAt: toIso(row.updatedat),
  };
}

export async function listHealthSymptoms(
  handle: DbHandle,
  input: { userId: string },
): Promise<HealthSymptom[]> {
  const rows = await handle
    .selectFrom('app.healthSymptoms')
    .selectAll()
    .where('ownerUserid', '=', input.userId)
    .orderBy('createdat', 'desc')
    .execute();
  return rows.map(toSymptomDto);
}

export async function createHealthSymptom(
  handle: DbHandle,
  input: { userId: string; name: string; description?: string | null },
): Promise<HealthSymptom> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 200) {
    throw new ValidationError('Enter a name between 1 and 200 characters.');
  }
  const row = await handle
    .insertInto('app.healthSymptoms')
    .values({ ownerUserid: input.userId, name, description: input.description ?? null })
    .returningAll()
    .executeTakeFirstOrThrow();
  return toSymptomDto(row);
}

export async function updateHealthSymptom(
  handle: DbHandle,
  input: { userId: string; id: string; painLevel?: number | null; notes?: string | null },
): Promise<HealthSymptom> {
  if (
    input.painLevel !== undefined &&
    input.painLevel !== null &&
    (!Number.isInteger(input.painLevel) || input.painLevel < 1 || input.painLevel > 10)
  ) {
    throw new ValidationError('Enter a whole number from 1 to 10.');
  }
  const row = await handle
    .updateTable('app.healthSymptoms')
    .set({
      ...(input.painLevel !== undefined ? { painLevel: input.painLevel } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedat: new Date(),
    })
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .returningAll()
    .executeTakeFirst();
  if (!row) throw new NotFoundError('Health symptom');
  return toSymptomDto(row);
}

export async function resolveHealthSymptom(
  handle: DbHandle,
  input: { userId: string; id: string },
): Promise<HealthSymptom> {
  const updated = await handle
    .updateTable('app.healthSymptoms')
    .set({ resolvedAt: new Date(), updatedat: new Date() })
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .where('resolvedAt', 'is', null)
    .returningAll()
    .executeTakeFirst();
  if (updated) return toSymptomDto(updated);
  const existing = await handle
    .selectFrom('app.healthSymptoms')
    .selectAll()
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .executeTakeFirst();
  if (!existing) throw new NotFoundError('Health symptom');
  return toSymptomDto(existing);
}

export async function removeHealthSymptom(
  handle: DbHandle,
  input: { userId: string; id: string },
): Promise<void> {
  const result = await handle
    .deleteFrom('app.healthSymptoms')
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .executeTakeFirst();
  if (Number(result.numDeletedRows) === 0) throw new NotFoundError('Health symptom');
}
