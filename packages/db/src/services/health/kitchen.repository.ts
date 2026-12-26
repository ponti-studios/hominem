import type { DbHandle } from '../../transaction';
import type { KitchenSnapshot } from './health.contracts';
import { toKitchenStock } from './kitchen.items';
import { toKitchenMeal } from './kitchen.meals';

export async function getKitchenSnapshot(
  handle: DbHandle,
  { userId }: { userId: string },
): Promise<KitchenSnapshot> {
  const recentMeals = handle
    .selectFrom('app.healthKitchenMeals')
    .where('ownerUserid', '=', userId)
    .orderBy('at', 'desc')
    .limit(100);
  const [stock, meals, entries] = await Promise.all([
    handle
      .selectFrom('app.healthKitchenStock')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .orderBy('name', 'asc')
      .execute(),
    recentMeals.selectAll().execute(),
    handle
      .selectFrom('app.healthKitchenMealEntries')
      .selectAll()
      .where('mealId', 'in', recentMeals.select('id'))
      .orderBy('line', 'asc')
      .execute(),
  ]);
  const entriesByMeal = Map.groupBy(entries, (entry) => entry.mealId);
  return {
    stock: stock.map(toKitchenStock),
    meals: meals.map((meal) => toKitchenMeal(meal, entriesByMeal.get(meal.id) ?? [])),
  };
}
