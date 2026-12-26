import { sql, type Selectable } from 'kysely';

import { ValidationError } from '../../errors';
import { runInTransaction, type DbHandle } from '../../transaction';
import type { AppHealthKitchenMealEntries, AppHealthKitchenStock } from '../../types/database';
import type { KitchenEditRequest, KitchenSnapshot, KitchenStock } from './health.contracts';
import {
  amountsToRestore,
  canonical,
  describeIngredients,
  nameKey,
  nextQuantity,
  parseItemId,
  requireName,
  round3,
  stockAmount,
  toKitchenUnit,
} from './kitchen.rules';
import { toIso } from './values';

type StockRow = Selectable<AppHealthKitchenStock>;
type MealEntryRow = Selectable<AppHealthKitchenMealEntries>;

const KITCHEN_LOCK_KEY = 753067219814;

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
      requireName(request.name);
    }

    if (request.kind === 'new') {
      const name = request.name.trim();
      const amount = stockAmount(request.amount, request.unit, true);
      const inserted = await trx
        .insertInto('app.healthKitchenStock')
        .values({
          ownerUserid: userId,
          name,
          nameKey: nameKey(name),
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
      const next = nextQuantity(request.kind, Number(item.quantity), amount);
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
        for (const [stockId, amount] of amountsToRestore(entries)) {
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
