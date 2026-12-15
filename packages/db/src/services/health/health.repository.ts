import { isObject } from '@hominem/utils';
import { sql, type Selectable } from 'kysely';

import { NotFoundError, ValidationError } from '../../errors';
import { runInTransaction, type DbHandle } from '../../transaction';
import type {
  AppHealthAppointments,
  AppHealthKitchenMealEntries,
  AppHealthKitchenStock,
  AppHealthSymptoms,
} from '../../types/database';

// Health domain (docs/tasks/health-domain.md): symptoms, visits, kitchen.
// Rows stay private; every export is a DTO (see hominem-database skill).

type SymptomRow = Selectable<AppHealthSymptoms>;
type AppointmentRow = Selectable<AppHealthAppointments>;
type StockRow = Selectable<AppHealthKitchenStock>;
type MealEntryRow = Selectable<AppHealthKitchenMealEntries>;

export interface HealthSymptomRecord {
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

export type AppointmentStatus = 'upcoming' | 'completed' | 'cancelled';

const APPOINTMENT_STATUSES: readonly AppointmentStatus[] = ['upcoming', 'completed', 'cancelled'];

function toAppointmentStatus(value: string): AppointmentStatus {
  const status = APPOINTMENT_STATUSES.find((candidate) => candidate === value);
  if (!status) throw new ValidationError(`Invalid appointment status: ${value}`);
  return status;
}

export interface HealthAppointmentRecord {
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

export type KitchenUnit = 'g' | 'ml' | 'each' | 'packs';

export interface KitchenStockRecord {
  id: number;
  name: string;
  unit: KitchenUnit;
  quantity: number;
}

export interface KitchenMealRecord {
  id: string;
  label: string;
  at: string;
  undone: boolean;
  reversible: boolean;
  ingredients: string;
}

export interface KitchenSnapshot {
  stock: KitchenStockRecord[];
  meals: KitchenMealRecord[];
}

export type KitchenEditRequest =
  | { kind: 'new'; name: string; unit: KitchenUnit; amount: number }
  | { kind: 'restock' | 'count'; item: string; amount: number }
  | { kind: 'meal'; name: string; ingredients: { item: string; amount: number }[] }
  | { kind: 'undo'; meal: string };

const iso = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

function toSymptomDto(row: SymptomRow): HealthSymptomRecord {
  return {
    id: row.id,
    userId: row.ownerUserid,
    name: row.name,
    description: row.description,
    painLevel: row.painLevel,
    notes: row.notes,
    resolvedAt: row.resolvedAt ? iso(row.resolvedAt) : null,
    createdAt: iso(row.createdat),
    updatedAt: iso(row.updatedat),
  };
}

// visitAt is stored as a timestamptz built from the client's naive date+time
// read as UTC, so splitting it back here round-trips the wall time exactly.
function splitVisitAt(value: string | Date): { date: string; time: string } {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

function toAppointmentDto(row: AppointmentRow): HealthAppointmentRecord {
  const { date, time } = splitVisitAt(row.visitAt);
  return {
    id: row.id,
    userId: row.ownerUserid,
    doctorName: row.doctorName,
    specialty: row.specialty,
    location: row.location,
    date,
    time,
    status: toAppointmentStatus(row.status),
    notes: row.notes,
    createdAt: iso(row.createdat),
    updatedAt: iso(row.updatedat),
  };
}

const KITCHEN_UNITS: readonly KitchenUnit[] = ['g', 'ml', 'each', 'packs'];

function toKitchenUnit(value: string): KitchenUnit {
  const unit = KITCHEN_UNITS.find((candidate) => candidate === value);
  if (!unit) throw new ValidationError(`Invalid kitchen unit: ${value}`);
  return unit;
}

function toStockDto(row: StockRow): KitchenStockRecord {
  return {
    id: Number(row.id),
    name: row.name,
    unit: toKitchenUnit(row.unit),
    quantity: Number(row.quantity),
  };
}

// --- Symptoms ---------------------------------------------------------------

export async function listHealthSymptoms(
  handle: DbHandle,
  input: { userId: string },
): Promise<HealthSymptomRecord[]> {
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
): Promise<HealthSymptomRecord> {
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
): Promise<HealthSymptomRecord> {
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
): Promise<HealthSymptomRecord> {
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

// --- Appointments -----------------------------------------------------------

export async function listHealthAppointments(
  handle: DbHandle,
  input: { userId: string },
): Promise<HealthAppointmentRecord[]> {
  const rows = await handle
    .selectFrom('app.healthAppointments')
    .selectAll()
    .where('ownerUserid', '=', input.userId)
    .orderBy('visitAt', 'asc')
    .execute();
  return rows.map(toAppointmentDto);
}

export async function createHealthAppointment(
  handle: DbHandle,
  input: {
    userId: string;
    doctorName: string;
    specialty?: string;
    location?: string;
    date: string;
    time: string;
    notes?: string | null;
  },
): Promise<HealthAppointmentRecord> {
  const doctorName = input.doctorName.trim();
  if (doctorName.length < 1 || doctorName.length > 200) {
    throw new ValidationError('Enter a clinician or practice name.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    throw new ValidationError('Enter a valid date and time.');
  }
  const row = await handle
    .insertInto('app.healthAppointments')
    .values({
      ownerUserid: input.userId,
      doctorName,
      specialty: input.specialty?.trim() ?? '',
      location: input.location?.trim() ?? '',
      visitAt: new Date(`${input.date}T${input.time}:00.000Z`),
      notes: input.notes ?? null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  return toAppointmentDto(row);
}

export async function setHealthAppointmentStatus(
  handle: DbHandle,
  input: { userId: string; id: string; status: AppointmentStatus },
): Promise<HealthAppointmentRecord> {
  const row = await handle
    .updateTable('app.healthAppointments')
    .set({ status: input.status, updatedat: new Date() })
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .returningAll()
    .executeTakeFirst();
  if (!row) throw new NotFoundError('Health appointment');
  return toAppointmentDto(row);
}

export async function removeHealthAppointment(
  handle: DbHandle,
  input: { userId: string; id: string },
): Promise<void> {
  const result = await handle
    .deleteFrom('app.healthAppointments')
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .executeTakeFirst();
  if (Number(result.numDeletedRows) === 0) throw new NotFoundError('Health appointment');
}

// --- Kitchen ----------------------------------------------------------------

const KITCHEN_LOCK_KEY = 753067219814;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

function stockAmount(value: number, unit: string, allowZero: boolean): number {
  const ok =
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1_000_000_000 &&
    (allowZero || value > 0) &&
    (unit === 'packs' ? round3(value) === value : Number.isInteger(value));
  if (!ok) {
    throw new ValidationError(
      'Use whole grams, millilitres or counts, or up to three decimal places for packs.',
    );
  }
  return value;
}

function parseItemId(value: string): string {
  if (!/^\d{1,9}$/.test(value)) throw new ValidationError('Choose a valid stock item.');
  return value;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function buildKitchenSnapshot(handle: DbHandle, userId: string): Promise<KitchenSnapshot> {
  const [stockRows, mealRows, entryRows] = await Promise.all([
    handle
      .selectFrom('app.healthKitchenStock')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .orderBy('name', 'asc')
      .execute(),
    handle
      .selectFrom('app.healthKitchenMeals')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .orderBy('at', 'desc')
      .limit(100)
      .execute(),
    handle
      .selectFrom('app.healthKitchenMealEntries')
      .selectAll()
      .where(
        'mealId',
        'in',
        handle
          .selectFrom('app.healthKitchenMeals')
          .select('id')
          .where('ownerUserid', '=', userId)
          .orderBy('at', 'desc')
          .limit(100),
      )
      .orderBy('line', 'asc')
      .execute(),
  ]);
  const entriesByMeal = new Map<string, MealEntryRow[]>();
  for (const entry of entryRows) {
    const list = entriesByMeal.get(entry.mealId) ?? [];
    list.push(entry);
    entriesByMeal.set(entry.mealId, list);
  }
  const fmt = (n: string | number | null) => (n === null ? '' : String(Number(n)));
  return {
    stock: stockRows.map(toStockDto),
    meals: mealRows.map((meal) => ({
      id: meal.id,
      label: meal.label,
      at: iso(meal.at),
      undone: meal.undone,
      reversible: meal.operationId !== null,
      ingredients: (entriesByMeal.get(meal.id) ?? [])
        .map((e) => [fmt(e.amount), e.unit, e.itemName].filter(Boolean).join(' '))
        .join(', '),
    })),
  };
}

export async function getKitchenSnapshot(
  handle: DbHandle,
  input: { userId: string },
): Promise<KitchenSnapshot> {
  return buildKitchenSnapshot(handle, input.userId);
}

export async function applyKitchenEdit(input: {
  userId: string;
  id: string;
  request: KitchenEditRequest;
}): Promise<KitchenSnapshot> {
  const { userId, id, request } = input;
  return runInTransaction(async (trx) => {
    await sql`select pg_advisory_xact_lock(${KITCHEN_LOCK_KEY})`.execute(trx);
    const prior = await trx
      .selectFrom('app.healthKitchenOperations')
      .select('request')
      .where('id', '=', id)
      .where('ownerUserid', '=', userId)
      .executeTakeFirst();
    if (prior) {
      if (canonical(prior.request) !== canonical(request)) {
        throw new ValidationError('This request ID already belongs to another edit.');
      }
      return buildKitchenSnapshot(trx, userId);
    }
    await trx
      .insertInto('app.healthKitchenOperations')
      .values({ id, ownerUserid: userId, request })
      .execute();

    if (request.kind === 'new' || request.kind === 'meal') {
      const name = request.name.trim();
      if (name.length < 1 || name.length > 100) {
        throw new ValidationError('Enter a name between 1 and 100 characters.');
      }
    }

    if (request.kind === 'new') {
      const name = request.name.trim();
      const amount = stockAmount(request.amount, request.unit, true);
      const inserted = await trx
        .insertInto('app.healthKitchenStock')
        .values({
          ownerUserid: userId,
          name,
          nameKey: name.toLowerCase().replace(/\s+/g, ' '),
          unit: request.unit,
          quantity: String(amount),
        })
        .onConflict((oc) => oc.columns(['ownerUserid', 'nameKey']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!inserted) {
        throw new ValidationError('That item is already in stock. Use Add stock instead.');
      }
    } else if (request.kind === 'restock' || request.kind === 'count') {
      const itemId = parseItemId(request.item);
      const item = await trx
        .selectFrom('app.healthKitchenStock')
        .selectAll()
        .where('id', '=', itemId)
        .where('ownerUserid', '=', userId)
        .executeTakeFirst();
      if (!item) throw new ValidationError('That item no longer exists.');
      const amount = stockAmount(request.amount, item.unit, request.kind === 'count');
      const next = round3(request.kind === 'restock' ? Number(item.quantity) + amount : amount);
      if (next > 1_000_000_000) throw new ValidationError('Quantity is too large.');
      await trx
        .updateTable('app.healthKitchenStock')
        .set({ quantity: String(next) })
        .where('id', '=', itemId)
        .where('ownerUserid', '=', userId)
        .execute();
    } else if (request.kind === 'meal') {
      if (
        !Array.isArray(request.ingredients) ||
        request.ingredients.length < 1 ||
        request.ingredients.length > 20
      ) {
        throw new ValidationError('Choose between 1 and 20 ingredients.');
      }
      const label = request.name.trim();
      await trx
        .insertInto('app.healthKitchenMeals')
        .values({ id, ownerUserid: userId, label, operationId: id })
        .execute();
      let line = 0;
      for (const ingredient of request.ingredients) {
        line += 1;
        const itemId = parseItemId(ingredient.item);
        const item = await trx
          .selectFrom('app.healthKitchenStock')
          .selectAll()
          .where('id', '=', itemId)
          .where('ownerUserid', '=', userId)
          .executeTakeFirst();
        if (!item) throw new ValidationError('An ingredient no longer exists.');
        const amount = stockAmount(ingredient.amount, item.unit, false);
        if (amount > Number(item.quantity)) {
          throw new ValidationError(`Not enough ${item.name}. Refresh stock and try again.`);
        }
        await trx
          .updateTable('app.healthKitchenStock')
          .set({ quantity: String(round3(Number(item.quantity) - amount)) })
          .where('id', '=', itemId)
          .where('ownerUserid', '=', userId)
          .execute();
        await trx
          .insertInto('app.healthKitchenMealEntries')
          .values({
            mealId: id,
            line,
            stockId: itemId,
            itemName: item.name,
            amount: String(amount),
            unit: item.unit,
          })
          .execute();
      }
    } else if (request.kind === 'undo') {
      const meal = await trx
        .selectFrom('app.healthKitchenMeals')
        .selectAll()
        .where('id', '=', request.meal)
        .where('ownerUserid', '=', userId)
        .executeTakeFirst();
      if (!meal || meal.operationId === null) {
        throw new ValidationError('Only meals logged in Health can be undone.');
      }
      if (!meal.undone) {
        await trx
          .updateTable('app.healthKitchenMeals')
          .set({ undone: true })
          .where('id', '=', request.meal)
          .where('ownerUserid', '=', userId)
          .execute();
        const entries = await trx
          .selectFrom('app.healthKitchenMealEntries')
          .select(['stockId', 'amount'])
          .where('mealId', '=', request.meal)
          .execute();
        const restore = new Map<string, number>();
        for (const e of entries) {
          if (e.stockId !== null && e.amount !== null) {
            restore.set(e.stockId, (restore.get(e.stockId) ?? 0) + Number(e.amount));
          }
        }
        for (const [stockId, amount] of restore) {
          const item = await trx
            .selectFrom('app.healthKitchenStock')
            .select('quantity')
            .where('id', '=', stockId)
            .where('ownerUserid', '=', userId)
            .executeTakeFirst();
          if (item) {
            await trx
              .updateTable('app.healthKitchenStock')
              .set({ quantity: String(round3(Number(item.quantity) + amount)) })
              .where('id', '=', stockId)
              .where('ownerUserid', '=', userId)
              .execute();
          }
        }
      }
    } else {
      throw new ValidationError('Invalid kitchen operation.');
    }
    return buildKitchenSnapshot(trx, userId);
  });
}

export const HealthRepository = {
  listSymptoms: listHealthSymptoms,
  createSymptom: createHealthSymptom,
  updateSymptom: updateHealthSymptom,
  resolveSymptom: resolveHealthSymptom,
  removeSymptom: removeHealthSymptom,
  listAppointments: listHealthAppointments,
  createAppointment: createHealthAppointment,
  setAppointmentStatus: setHealthAppointmentStatus,
  removeAppointment: removeHealthAppointment,
  getKitchenSnapshot,
  applyKitchenEdit,
};
