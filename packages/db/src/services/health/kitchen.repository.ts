import { isDeepStrictEqual } from 'node:util';

import { sql, type Selectable } from 'kysely';

import { ValidationError } from '../../errors';
import { runInTransaction, type DbHandle } from '../../transaction';
import type { AppHealthKitchenMealEntries, AppHealthKitchenStock } from '../../types/database';
import {
  KITCHEN_UNITS,
  type KitchenEditRequest,
  type KitchenSnapshot,
  type KitchenStock,
  type KitchenUnit,
} from './health.contracts';
import { addItem, changeStock, logMeal, undoMeal } from './kitchen.edits';
import { toIso } from './values';

type StockRow = Selectable<AppHealthKitchenStock>;
type MealEntryRow = Selectable<AppHealthKitchenMealEntries>;

const KITCHEN_LOCK_KEY = 753067219814;

function toKitchenUnit(value: string): KitchenUnit {
  const unit = KITCHEN_UNITS.find((candidate) => candidate === value);
  if (!unit) throw new ValidationError(`Invalid kitchen unit: ${value}`);
  return unit;
}

function describeIngredients(entries: MealEntryRow[]): string {
  return entries
    .map((entry) =>
      [entry.amount === null ? '' : String(Number(entry.amount)), entry.unit, entry.itemName]
        .filter(Boolean)
        .join(' '),
    )
    .join(', ');
}

function toStockDto(row: StockRow): KitchenStock {
  return {
    id: Number(row.id),
    name: row.name,
    unit: toKitchenUnit(row.unit),
    quantity: Number(row.quantity),
  };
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
  return {
    stock: stockRows.map(toStockDto),
    meals: mealRows.map((meal) => ({
      id: meal.id,
      label: meal.label,
      at: toIso(meal.at),
      undone: meal.undone,
      reversible: meal.operationId !== null,
      ingredients: describeIngredients(entriesByMeal.get(meal.id) ?? []),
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
    if (await recordOperation(trx, userId, id, request)) {
      await performEdit(trx, userId, id, request);
    }
    return buildKitchenSnapshot(trx, userId);
  });
}

// True the first time an edit's ID is seen. A retry of the same edit changes nothing.
async function recordOperation(
  trx: DbHandle,
  userId: string,
  id: string,
  request: KitchenEditRequest,
): Promise<boolean> {
  const prior = await trx
    .selectFrom('app.healthKitchenOperations')
    .select('request')
    .where('id', '=', id)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (!prior) {
    await trx
      .insertInto('app.healthKitchenOperations')
      .values({ id, ownerUserid: userId, request })
      .execute();
    return true;
  }
  if (!isDeepStrictEqual(prior.request, request)) {
    throw new ValidationError('This request ID already belongs to another edit.');
  }
  return false;
}

function performEdit(trx: DbHandle, userId: string, id: string, request: KitchenEditRequest) {
  switch (request.kind) {
    case 'new':
      return addItem(trx, userId, request);
    case 'restock':
    case 'count':
      return changeStock(trx, userId, request);
    case 'meal':
      return logMeal(trx, userId, id, request);
    case 'undo':
      return undoMeal(trx, userId, request.meal);
  }
}
