// What each kind of kitchen edit does to the database. Requests arrive already validated by
// `KitchenEditRequestSchema`; these only check what needs the stored stock to decide.
import { sql, type Selectable } from 'kysely';

import { ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppHealthKitchenStock } from '../../types/database';
import type { KitchenEditRequest } from './health.contracts';

type NewItem = Extract<KitchenEditRequest, { kind: 'new' }>;
type StockChange = Extract<KitchenEditRequest, { kind: 'restock' | 'count' }>;
type Meal = Extract<KitchenEditRequest, { kind: 'meal' }>;
type StockRow = Selectable<AppHealthKitchenStock>;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function addItem(trx: DbHandle, userId: string, { name, unit, amount }: NewItem) {
  requireAmount(amount, unit, { allowZero: true });
  const added = await trx
    .insertInto('app.healthKitchenStock')
    .values({
      ownerUserid: userId,
      name,
      nameKey: name.toLowerCase().replace(/\s+/g, ' '),
      unit,
      quantity: String(amount),
    })
    .onConflict((oc) => oc.columns(['ownerUserid', 'nameKey']).doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!added) throw new ValidationError('That item is already in stock. Use Add stock instead.');
}

export async function changeStock(trx: DbHandle, userId: string, change: StockChange) {
  const item = await findItem(trx, userId, change.item);
  requireAmount(change.amount, item.unit, { allowZero: change.kind === 'count' });
  const quantity =
    change.kind === 'count' ? change.amount : round3(Number(item.quantity) + change.amount);
  if (quantity > 1_000_000_000) throw new ValidationError('Quantity is too large.');
  await setQuantity(trx, item, quantity);
}

export async function logMeal(trx: DbHandle, userId: string, id: string, meal: Meal) {
  await trx
    .insertInto('app.healthKitchenMeals')
    .values({ id, ownerUserid: userId, label: meal.name, operationId: id })
    .execute();
  for (const [index, ingredient] of meal.ingredients.entries()) {
    const item = await takeFromStock(trx, userId, ingredient);
    await trx
      .insertInto('app.healthKitchenMealEntries')
      .values({
        mealId: id,
        line: index + 1,
        stockId: item.id,
        itemName: item.name,
        amount: String(ingredient.amount),
        unit: item.unit,
      })
      .execute();
  }
}

export async function undoMeal(trx: DbHandle, userId: string, mealId: string) {
  const meal = await trx
    .selectFrom('app.healthKitchenMeals')
    .select(['operationId', 'undone'])
    .where('id', '=', mealId)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (!meal || meal.operationId === null) {
    throw new ValidationError('Only meals logged in Health can be undone.');
  }
  if (meal.undone) return;
  await trx
    .updateTable('app.healthKitchenMeals')
    .set({ undone: true })
    .where('id', '=', mealId)
    .execute();
  await returnToStock(trx, userId, mealId);
}

async function takeFromStock(
  trx: DbHandle,
  userId: string,
  { item: itemId, amount }: Meal['ingredients'][number],
) {
  const item = await findItem(trx, userId, itemId, 'An ingredient no longer exists.');
  requireAmount(amount, item.unit, { allowZero: false });
  if (amount > Number(item.quantity)) {
    throw new ValidationError(`Not enough ${item.name}. Refresh stock and try again.`);
  }
  await setQuantity(trx, item, round3(Number(item.quantity) - amount));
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

async function findItem(
  trx: DbHandle,
  userId: string,
  id: string,
  missing = 'That item no longer exists.',
) {
  const item = await trx
    .selectFrom('app.healthKitchenStock')
    .selectAll()
    .where('id', '=', id)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (!item) throw new ValidationError(missing);
  return item;
}

async function setQuantity(trx: DbHandle, item: StockRow, quantity: number) {
  await trx
    .updateTable('app.healthKitchenStock')
    .set({ quantity: String(quantity) })
    .where('id', '=', item.id)
    .execute();
}

function requireAmount(amount: number, unit: string, { allowZero }: { allowZero: boolean }) {
  const precise = unit === 'packs' ? round3(amount) === amount : Number.isInteger(amount);
  if (!precise || (amount === 0 && !allowZero)) {
    throw new ValidationError(
      'Use whole grams, millilitres or counts, or up to three decimal places for packs.',
    );
  }
}
