import { Hono } from 'hono';

import {
  addKitchenItem,
  getKitchenSnapshot,
  logKitchenMeal,
  recountKitchenItem,
  restockKitchenItem,
  undoKitchenMeal,
} from '../../application/health.service';
import {
  IdempotencyKeySchema,
  KitchenItemParamSchema,
  KitchenMealParamSchema,
  KitchenPastMealParamSchema,
  KitchenRecountSchema,
  KitchenRestockSchema,
  NewKitchenItemSchema,
  NewKitchenMealSchema,
} from '../../schemas/health.schema';
import type { AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Thin adapter mounted under the health routes, which require a signed-in person.
export const kitchenRoutes = new Hono<AppContext>()
  .get('/', async (c) => {
    return c.json(await getKitchenSnapshot(c.get('auth')!.userId));
  })
  .post(
    '/items',
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', NewKitchenItemSchema),
    async (c) => {
      const key = c.req.valid('header')['idempotency-key'];
      const item = c.req.valid('json');
      return c.json(await addKitchenItem(c.get('auth')!.userId, key, item), 201);
    },
  )
  .patch(
    '/items/:id',
    zValidator('param', KitchenItemParamSchema),
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', KitchenRecountSchema),
    async (c) => {
      const { id: itemId } = c.req.valid('param');
      const key = c.req.valid('header')['idempotency-key'];
      const { quantity } = c.req.valid('json');
      const item = await recountKitchenItem(c.get('auth')!.userId, itemId, key, quantity);
      return c.json(item);
    },
  )
  .post(
    '/items/:id/restocks',
    zValidator('param', KitchenItemParamSchema),
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', KitchenRestockSchema),
    async (c) => {
      const { id: itemId } = c.req.valid('param');
      const key = c.req.valid('header')['idempotency-key'];
      const { amount } = c.req.valid('json');
      const item = await restockKitchenItem(c.get('auth')!.userId, itemId, key, amount);
      return c.json(item, 201);
    },
  )
  .put(
    '/meals/:id',
    zValidator('param', KitchenMealParamSchema),
    zValidator('json', NewKitchenMealSchema),
    async (c) => {
      const { id: mealId } = c.req.valid('param');
      const meal = c.req.valid('json');
      return c.json(await logKitchenMeal(c.get('auth')!.userId, mealId, meal));
    },
  )
  .delete('/meals/:id', zValidator('param', KitchenPastMealParamSchema), async (c) => {
    const { id: mealId } = c.req.valid('param');
    return c.json(await undoKitchenMeal(c.get('auth')!.userId, mealId));
  });
