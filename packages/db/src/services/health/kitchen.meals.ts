import { sql, type Selectable } from 'kysely';

import { ConflictError, NotFoundError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppHealthKitchenMealEntries, AppHealthKitchenMeals } from '../../types/database';
import type { KitchenMeal, NewKitchenMeal } from './health.contracts';
import { findKitchenItem } from './kitchen.items';
import { once, requirePrecision, writeKitchen } from './kitchen.write';
import { toIso } from './values';

type MealRef = { userId: string; mealId: string };

export function logKitchenMeal({
  userId,
  mealId,
  meal,
}: MealRef & { meal: NewKitchenMeal }): Promise<KitchenMeal> {
  return writeKitchen(async (trx) => {
    await once(trx, { userId, key: mealId, request: { kind: 'meal', ...meal } }, async () => {
      await trx
        .insertInto('app.healthKitchenMeals')
        .values({ id: mealId, ownerUserid: userId, label: meal.name, operationId: mealId })
        .execute();
      for (const [index, ingredient] of meal.ingredients.entries()) {
        const item = await takeFromStock(trx, userId, ingredient);
        await trx
          .insertInto('app.healthKitchenMealEntries')
          .values({
            mealId,
            line: index + 1,
            stockId: item.id,
            itemName: item.name,
            amount: String(ingredient.amount),
            unit: item.unit,
          })
          .execute();
      }
    });
    return readMeal(trx, { userId, mealId });
  });
}

export function undoKitchenMeal({ userId, mealId }: MealRef): Promise<KitchenMeal> {
  return writeKitchen(async (trx) => {
    const meal = await findMeal(trx, { userId, mealId });
    if (meal.operationId === null) {
      throw new ConflictError('Only meals logged in Health can be undone.');
    }
    if (!meal.undone) {
      await trx
        .updateTable('app.healthKitchenMeals')
        .set({ undone: true })
        .where('id', '=', mealId)
        .execute();
      await returnToStock(trx, userId, mealId);
    }
    return readMeal(trx, { userId, mealId });
  });
}

export function toKitchenMeal(
  meal: Selectable<AppHealthKitchenMeals>,
  entries: Selectable<AppHealthKitchenMealEntries>[],
): KitchenMeal {
  return {
    id: meal.id,
    label: meal.label,
    at: toIso(meal.at),
    undone: meal.undone,
    reversible: meal.operationId !== null,
    ingredients: entries
      .map((entry) =>
        [entry.amount === null ? '' : String(Number(entry.amount)), entry.unit, entry.itemName]
          .filter(Boolean)
          .join(' '),
      )
      .join(', '),
  };
}

async function findMeal(trx: DbHandle, { userId, mealId }: MealRef) {
  const meal = await trx
    .selectFrom('app.healthKitchenMeals')
    .selectAll()
    .where('id', '=', mealId)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (!meal) throw new NotFoundError('Meal');
  return meal;
}

async function readMeal(trx: DbHandle, ref: MealRef) {
  const meal = await findMeal(trx, ref);
  const entries = await trx
    .selectFrom('app.healthKitchenMealEntries')
    .selectAll()
    .where('mealId', '=', ref.mealId)
    .orderBy('line', 'asc')
    .execute();
  return toKitchenMeal(meal, entries);
}

async function takeFromStock(
  trx: DbHandle,
  userId: string,
  { item: itemId, amount }: NewKitchenMeal['ingredients'][number],
) {
  const item = await findKitchenItem(trx, { userId, itemId });
  requirePrecision(amount, item.unit);
  if (amount > Number(item.quantity)) {
    throw new ConflictError(`Not enough ${item.name}. Refresh stock and try again.`);
  }
  await trx
    .updateTable('app.healthKitchenStock')
    .set({ quantity: sql`quantity - ${amount}` })
    .where('id', '=', item.id)
    .execute();
  return item;
}

async function returnToStock(trx: DbHandle, userId: string, mealId: string) {
  const entries = await trx
    .selectFrom('app.healthKitchenMealEntries')
    .select(['stockId', 'amount'])
    .where('mealId', '=', mealId)
    .execute();
  for (const { stockId, amount } of entries) {
    if (stockId === null || amount === null) continue;
    await trx
      .updateTable('app.healthKitchenStock')
      .set({ quantity: sql`quantity + ${amount}` })
      .where('id', '=', stockId)
      .where('ownerUserid', '=', userId)
      .execute();
  }
}
