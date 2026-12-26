import { db } from '@hominem/db/core';
import { HealthRepository } from '@hominem/db/health';
import {
  KitchenRecountSchema,
  KitchenRestockSchema,
  NewKitchenItemSchema,
  NewKitchenMealSchema,
} from '@hominem/db/health/contracts';
import { Hono } from 'hono';

import {
  IdempotencyKeySchema,
  KitchenItemParamSchema,
  KitchenMealParamSchema,
  KitchenPastMealParamSchema,
} from '../../schemas/health.schema';
import type { AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Mounted under the health routes, which require a signed-in person.
export const kitchenRoutes = new Hono<AppContext>()
  .get('/', async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await HealthRepository.getKitchenSnapshot(db, { userId }));
  })
  .post(
    '/items',
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', NewKitchenItemSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const key = c.req.valid('header')['idempotency-key'];
      const item = c.req.valid('json');
      return c.json(await HealthRepository.addKitchenItem({ userId, key, item }), 201);
    },
  )
  .patch(
    '/items/:id',
    zValidator('param', KitchenItemParamSchema),
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', KitchenRecountSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const { id: itemId } = c.req.valid('param');
      const key = c.req.valid('header')['idempotency-key'];
      const { quantity } = c.req.valid('json');
      const item = await HealthRepository.recountKitchenItem({ userId, itemId, key, quantity });
      return c.json(item);
    },
  )
  .post(
    '/items/:id/restocks',
    zValidator('param', KitchenItemParamSchema),
    zValidator('header', IdempotencyKeySchema),
    zValidator('json', KitchenRestockSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const { id: itemId } = c.req.valid('param');
      const key = c.req.valid('header')['idempotency-key'];
      const { amount } = c.req.valid('json');
      const item = await HealthRepository.restockKitchenItem({ userId, itemId, key, amount });
      return c.json(item, 201);
    },
  )
  .put(
    '/meals/:id',
    zValidator('param', KitchenMealParamSchema),
    zValidator('json', NewKitchenMealSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const { id: mealId } = c.req.valid('param');
      const meal = c.req.valid('json');
      return c.json(await HealthRepository.logKitchenMeal({ userId, mealId, meal }));
    },
  )
  .delete('/meals/:id', zValidator('param', KitchenPastMealParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id: mealId } = c.req.valid('param');
    return c.json(await HealthRepository.undoKitchenMeal({ userId, mealId }));
  });
